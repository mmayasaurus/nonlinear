# What a script can't read in the plans

`scripts/bring-plans.py` makes an issue in Nonlinear for each task that isn't finished. Most of what it needs stands in the plans. This page has the rest:

- **A title,** where the plan has none that somebody understands who doesn't know the plan. Without one here, the title is the line under which the task is saved in git (`git commit -m "core: …"`, without what stands before the colon).
- **What a task waits for,** where the plan has no line "Waits for", or one that says it for only a part of the task. `nothing` means that it can begin now. A whole part of a plan stands as the task that ends it.
- **What an issue is for,** in one sentence with which it begins (`For`).
- **What "done" means** (`Done`), as few lines as possible. Each is a whole sentence that somebody can answer with yes or no who has only the issue. So none names a step or a decision by its number. What only the owner can do has a line of its own that begins with "The owner has", and a task that is begun says what is still missing. An agent can't change these lines later. Without any here, the script makes them out of the plan's tests, which rarely says enough.
- **What only the owner can decide,** at the task that needs it first, with the plan's own recommendation as the pick.

A task is written `9e/10b`: the plan, then the number. The names of the plans stand at the head of the script. Whoever adds a task to a plan adds it here too. A number is never given to another task: a new one between two others gets a letter. `scripts/bring-plans.py --check` says what doesn't fit.

**Each question has a number in its task,** such as `- Question 2:`, and the script writes it behind the reason that the owner reads. So a question can be worded better here without being asked twice, and two that sound alike are two. One that asks something else gets a number that none had before at that task.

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
| 1b/17 | The first start, backups, looking inside one, and settings | nothing |
| 1b/18 | Choose which GitHub repositories a team follows | nothing |
| 1b/18b | Usage and stats: what is left of each AI plan, and what was done | 1b/16 |
| 1b/19 | Prove that the window is safe enough for real work | 1b/7, 1b/9 to 18b, 13/1 |
| 1b/20 | First real use: close the first tables, and Nonlinear follows its own work | 1b/19 |
| 1c/1 | Try Linear's real interface with a key that can only read | nothing |
| 1c/3 | Keep what came from Linear, and from where | 1b/5 |
| 1c/4 | Turn what came from Linear into issues of ours | 1c/2, 1c/3 |
| 1c/5 | Give "Practice" a window and a place of its own | 1c/4, 1b/17 |
| 1c/6 | A report that compares Linear with the copy of it | 1c/2, 1c/4 |
| 1c/7 | The copy from Linear in the window, and the first real run | 1c/1, 1c/5, 1c/6, 1b/8 |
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
| 4/14b | Anything can be a tab or pinned to the sidebar | 4/14 |
| 4/14c | Arrange the sidebar, with sections of your own | 4/14b |
| 4/14d | A menu with a right-click on everything | 4/14b |
| 4/14e | Keep a chat or any screen in view, or pop it out | 4/14b |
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
| 5/15 | Wake an agent that has finished, when you ask for it | 5/7, 5/11, 12/11 |
| 5/16 | Attack the rooms, prove them, and use them | 5/7 to 14 |
| 6/1 | Try what the orchestrator's program can do | |
| 6/2 | An orchestrator can put the issues of its project in order | |
| 6/3 | The orchestrator works with Nonlinear's own tools and nothing else | |
| 6/4 | The orchestrator offers a change, and you press the button | |
| 6/5 | The Plan page, where you talk with a project's orchestrator | |
| 6/7 | Prove the orchestrator's chat, and use it for the first time | 6/6 |
| 6/8 | Talk with a project's orchestrator from the phone | |
| 6/9 | | 6/7, 12/16, 3/2 to 5 |
| 6/10 | Keep a goal and the plan for it | 6/9, 6c/29 |
| 6/11 | Nothing happens for a goal that your yes doesn't cover | 6/10, programs/3 |
| 6/12 | Show the whole plan of a goal, and take your yes in the app's own pane | |
| 6/13 | | 6/11, 12/12, 3/5 |
| 6/14 | Carry out an approved plan, step by step | |
| 6/15 | A goal rests at a limit, goes on later, and costs money only if you said so | |
| 6/16 | Notice an agent that hangs, and ask you after three tries | |
| 6/17 | Ask the orchestrator's model only where judgment is needed | |
| 6/18 | Somebody else checks each piece of a goal | |
| 6/22 | The Plan page shows how a goal goes, and why | |
| 6/23 | Attack goals, prove them, and ask the owner | 6/21, 6/22, 9h/22, 9h/23, 9i/6 |
| 6c/25 | Try how well a model can be picked for a question | |
| 6c/26 | Say which agent does which job, and which accounts may get work | |
| 6c/29 | Keep all rules in one store, and put together what an agent is told | |
| 6c/30 | Hand your rules to every agent | 6c/29, 12/16 |
| 6c/31 | Find out what may be read of the companies' own instructions | |
| 6c/32 | Read a company's own instructions for the installed version | |
| 6c/33 | Keep your changes to a company's instructions when a new version comes | |
| 6c/34 | One page "Rules" for all that agents have to follow | |
| 6c/34b | Change what a company tells its agent, or leave it out | |
| 6c/36 | Count how well each kind of work went, by who did it | |
| 6c/38 | Say yes once to "whoever suits", out of the accounts it names | |
| 6c/39 | Use every plan before a key that costs money | |
| 6c/40 | Agents hand questions on, and offer work with a button | |
| 6c/42 | Attack the picking, prove it, and ask the owner | 6c/41 |
| 6d/43 | | 6c/35, 6c/36, 6c/37, 6c/38, 6c/39, 11/4, 9c/2, 9c/3, 9c/4 |
| 6d/45 | Check rules at each step, and let only you turn a protection off | |
| 6d/47 | Say a rule to an agent when it matters | |
| 6d/48 | Say which step of the work comes next | |
| 6d/49 | Choose reviewers in Reviews and review changes before opening a pull request | |
| 6d/50 | Run a command of your own as a step of the work | |
| 6d/54 | Ways of working in the window, and how each rule is kept | |
| 6d/54a | Choose agents once, and save the choice as a team | 6c/34 |
| 6d/54b | One box for every wish: "What should be different?" | |
| 6d/55 | Attack ways of working, prove them, and ask the owner | 6d/54b |
| 6d/57 | Send a way of working as a file, and keep one in a repository | 6d/56 |
| 7/1 | A person reads what the trial for pages left open | nothing |
| 7/2 | | nothing |
| 7/4 | Keep every word when you and an agent write in the same page | 7/3, 1b/20 |
| 7/5 | A tree of pages, with somebody who looks after each | 7/4 |
| 7/6 | | 7/5 |
| 7/7 | The editor for pages | 7/1, 7/2, 1b/20 |
| 7/8 | | 7/4, 7/7 |
| 7/9 | "Docs" in the window: the tree, a page, and its versions | 7/5, 7/7 |
| 7/9b | One window "Share…" for who can see a thing, your agents first | |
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
| 8/6 | Let agents see, check and read the selected part of a canvas | 8/5 |
| 8/7 | Draw on a canvas in the window | 8/5 |
| 8/8 | Play through screens and see three widths together | 8/3, 8/7, 8/15 |
| 8/8a | Check a screen and ask for a fix | 8/8, 8/6 |
| 8/9 | Mark a spot on the canvas, and write a note there | 8/3, 8/7 |
| 8/10 | Compare versions and keep the design that was picked | 8/8a, 8/9 |
| 8/11 | Prove that the canvas loses nothing | 8/4, 8/6, 8/10 |
| 8/12 | | 8/11, 5/2 to 6 |
| 8/13 | Use the same chat beside a canvas and in Chats | 8/12, 8/19, 6/7, 12/15c |
| 8/14 | Agents put pictures and screens on a canvas, and make pictures | 8/3, 8/5, 8/6, 8/8 |
| 8/15 | Change several parts by hand and save one version | 8/6, 8/9 |
| 8/16 | Bring in the project’s real look and ask for opinions | 8/13 |
| 8/16a | Start a canvas with a sentence and guide the alternatives | 8/16, 6d/54a |
| 8/17 | Touch up a picture: background, filters, crop, brush | 8/7 |
| 8/18 | Save a canvas as a file, and send it to chats, rooms, issues and pages | 8/2, 8/5 |
| 8/19 | Build from the picked version and compare what comes back | 8/10, 7/7, 7/11 |
| 8/20 | Bring a running page onto a canvas | 8/14, watching/4 |
| 8/21 | Take one real screen the whole way, from idea to built | 8/16a, 8/17, 8/18, 8/19 |
| 9a/1 | Draw the rest of planning: the small and the dark pages | nothing |
| 9a/2 | Estimates on a scale, and projects that hold their work back | |
| 9a/4 | Automations that act when an issue comes in | |
| 9a/5 | What agents find waits in Triage for your yes | |
| 9a/7 | Triage, templates and the page "Automations" | |
| 9a/8 | Milestones, and projects that wait for each other | |
| 9a/11 | A project's page shows its steps, its course and its updates | |
| 9a/12 | Make issues that come back | |
| 9a/14 | Recurring issues and votes in the window | |
| 9a/14b | Ask agents for opinions on an idea and compare their reasons | 9a/13, 9a/14, 6d/54a, 12/15d |
| 9a/15 | Cycles: what the team works on in these weeks | |
| 9a/16 | Initiatives: several projects with one aim | |
| 9a/17 | Cycles and the roadmap in the window, and a file for your calendar | |
| 9a/18 | Bring milestones, cycles, updates and templates over from Linear | |
| 9a/19 | Prove planning | 9a/7, 9a/11, 9a/14, 9a/17, 9a/18 |
| 9a/20 | Take turns in Triage, and initiatives that a team owns | 9a/19, 9f/13 |
| 9b/1 | Draw automation and reports, and try what no page documents | nothing |
| 9b/2 | Automations that begin with an event or at a time, tried on the past first | |
| 9b/6 | Make, try and switch automations in the window | 9b/1, 9b/2, 9b/3, 9b/4, 9b/5, 9a/7 |
| 9b/7 | Say when something urgent waits too long | |
| 9b/8 | Show in the window how long something may wait | |
| 9b/9 | Count everything about the work in one place | |
| 9b/10 | Charts about the work, with the issues behind each number | |
| 9b/11 | Dashboards: several charts on one page | |
| 9b/14 | Hours and reports in the window | |
| 9b/16 | Draft the "What is new" of a release from finished work | |
| 9b/18 | A hill chart: what is still being worked out, and what is only left to do | |
| 9b/19 | Start a way of working or ask an agent within the limits of an automation | 9b/6, 6/23, 12/16, 6d/50, 6d/51, 6d/53, 6d/54a |
| 9b/20 | Prove automation and reports | 9b/6, 9b/8, 9b/11, 9b/14, 9b/17, 9b/18 |
| 9b/21 | Targets, releases and dashboards for more than one person | 9b/20, 9f/13 |
| 9c/1 | Draw code review, and try what a reviewing agent can do | nothing |
| 9c/2 | | 9c/1, 11/4 |
| 9c/3 | | 9c/2, 8/3, 11/3, 6c/29 |
| 9c/4 | | 9c/3 |
| 9c/5 | | 9c/3, 12/9 |
| 9c/6 | | 9c/3, 11/6 |
| 9c/6b | See findings beside the code, and a queue sorted by risk | 9c/6, 11/20, 6c/34 |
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
| 9d/8 | A public page about a project, with words written for the public | 9d/2, 9e/10b |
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
| 9d/18 | | 9d/4, 9e/2, 9e/3 |
| 9d/19 | Send photos and files from the phone | |
| 9d/20 | Votes, guests, and requests from Slack: what one person doesn't need | 9d/17, 9f/13 |
| 9e/1 | Draw the connections, and try what they stand on | nothing |
| 9e/2 | Each program and agent reads only what it may see | 9e/1, 1b/20 |
| 9e/3 | | 9e/2 |
| 9e/4 | | 9e/3 |
| 9e/5 | | 9e/3 |
| 9e/6 | Other apps and mail: see what gets in, and end it | 9e/3 |
| 9e/8 | The page for webhooks | 9e/7 |
| 9e/9 | | 9e/1, 1c/4 |
| 9e/10 | | 9e/1, 1b/20 |
| 9e/10b | Look through a text for secrets before it leaves this Mac | 1b/20, 9i/6 |
| 9e/10c | | 9e/9, 9e/10, 9e/10b, 12/9 |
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
| 9f/6b | | 9f/6, runs/1b, 7/13, 7/23, 12/9 |
| 9f/7 | | 9f/13 |
| 9f/7b | | 9f/6b |
| 9f/7c | | 9f/7b, 9e/10b |
| 9f/7d | | 9f/7b |
| 9f/7e | | 9f/7b, 5/2 to 7 |
| 9f/7g | | 9f/7d, 9f/7e |
| 9f/7h | | 9f/7d, 9f/7e, 9i/26 |
| 9f/7i | | 9f/7h |
| 9f/7j | Send each person only that part of a profile that is for them | 9f/7i |
| 9f/8 | An inbox, drafts and favorites for each person | 9f/13 |
| 9f/9 | | 9f/7b, 7/21 |
| 9f/10 | A person works on somebody else's board in the browser | 9f/7, 9f/8 |
| 9f/10b | | 9f/7b |
| 9f/10c | "Shared with me" in the window | 9f/10b |
| 9f/10d | News about what others share, and asking for more | 9f/10c, 1b/12 |
| 9f/10e | | 9f/10d |
| 9f/10f | | 9f/10d, 9f/13 |
| 9f/11 | The pages for people and their teams | 9f/7, 9f/8 |
| 9f/11b | Share with other people, in the same window "Share…" | 9f/7c, 7/9b |
| 9f/11c | The pages for people whom you share with, and their rooms | 9f/7d, 9f/7e |
| 9f/11d | Profiles in the window, for people and for agents | 9f/7j |
| 9f/11e | | 9f/11d, 13/6 |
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
| 9h/13 | The bell at a saved view: hear what comes into it | |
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
| 9i/1 | Bring the plan for what other apps do well up to date, and draw it | nothing |
| 9i/2 | Keep the files of a folder before each turn, and show what changed | |
| 9i/7 | How full a chat is | 12/3, 12/6, 9h/17 |
| 9i/6d | Choose which agents a limit covers | 6d/54a, 6/15 |
| 9i/7b | See what uses tokens and change the settings that matter most | 9i/7 |
| 9i/7c | Refresh context automatically in the same chat at a chosen limit | 9i/7, 9i/7b, 12/7b, 12/15c, 12/15d, watching/9 |
| 9i/8 | | 12/6, 7/12, 8/8 |
| 9i/11 | | 12/12, 8/6, 9h/12 |
| 9i/12 | | 12/12, watching/8, 9h/24 |
| 9i/22 | Templates and fields for pages | 9a/3, 7/4, 7/5, 7/8, 7/12, 4/4, 7/9b |
| 9i/22b | Suggest changes to a page and review each passage on the page or in the Inbox | 9i/22, 7/22, 7/6, 9f/11b |
| 9i/23 | | 7/12 |
| 9i/24 | | 12/15b, 6/15 |
| 9i/25 | | 6/4, 6/5, 9b/19, 9h/25 |
| 9i/27 | Small mends against what people complain about most | 2/15, 12/16 |
| 9i/28 | Moved things leave a line, and old words find the new ones | 13/1 |
| 9i/29 | Prove the way back, the last stop and the look for keys | 9i/2 to 28 |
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
| 11/6b | A sidebar with tabs beside each chat: changes, files, background tasks | 11/6, 5/5 |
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
| 12/7b | The small things of a conversation: Esc, times, copy, find, notices, archive | 12/7 |
| 12/8 | The page where you set how a model thinks and answers | 12/5, 12/6 |
| 12/9 | Prove that chats lose nothing, and use them for the first time | 12/3b, 12/5, 12/7, 12/8 |
| 12/9e | Bring in what another AI knows about you and your projects | 12/9b |
| 12/9c | Keep chats for as long as you want | 12/2, 12/6, 12/9, 12/9b, programs/2 |
| 12/9d | Chat on a ChatGPT plan without Codex | 12/6, programs/8b |
| 12/10 | | 12/9 |
| 12/11 | A pane that the app draws itself, where agents are started | 12/10 |
| 12/12 | | 12/11 |
| 12/13 | Let Codex, Antigravity and other programs work in a project | 12/12 |
| 12/13b | Let an agent program work that Nonlinear doesn't know | 12/13, openrouter/6 |
| 12/13c | A project knows its folder and its repository at GitHub | 12/13 |
| 12/13d | An agent in a chat remembers and has its tools, as in its own app | 12/13 |
| 12/13e | What agents know about you and about a project | 12/13 |
| 12/13f | Rule files such as CLAUDE.md and AGENTS.md in one place | 12/13d, 12/13e |
| 12/14 | A chat shows its issues and pull requests beside it | 12/13 |
| 12/15 | "May I?": answer in the pane what an agent asks for | 12/14 |
| 12/15b | An agent hands a small task to a model of your own | |
| 12/15c | What a chat needs while its agent works: "/" and "@", a plan first, notes sent together | 12/15 |
| 12/15d | Fork, chapters and more at every message, what a turn changed, suggestions, "Go ahead" | 12/7b, 12/15 |
| 12/16 | Let one of your own models work, then attack chats that work | 12/15, 9i/3 |
| 13/1 | Easy settings first, the rest folded, and words explained by a little "i" | |
| 13/1b | One list of settings, and each setting where one looks for it | 13/1, 12/15d, 9i/7c, 6d/49 |
| 13/2 | Get the certificate, and try the signed app | 1b/20 |
| 13/3 | Open the app on a Mac that has nothing else on it | 1b/20 |
| 13/3b | Start again by itself after a crash, and give up after three tries | 1b/20 |
| 13/4 | One file to download, signed on your Mac | |
| 13/5 | | 13/4 |
| 13/6 | Say what leaves this Mac, and take Nonlinear off a Mac again | 1b/20 |
| 13/7 | Report trouble without giving anything private away | 13/6 |
| 13/8 | Try the download on a Mac that has never seen Nonlinear | 13/3, 13/5, 13/7 |
| 13/8b | | 13/8 |
| 13/9 | One press sets up everything, and the setup goes on where it stopped | 13/8 |
| 13/10 | | 13/9 |
| 13/11 | "Practice", filled with made-up issues | 13/9, 1c/5, 1c/7 |
| 13/12 | The pages of the setup | 13/8b, 13/9, 2/10b, 12/15 |
| 13/12b | "How am I set up?": what is connected and what isn't | 13/12 |
| 13/13 | "Set it up for me": a setup from your own words | 13/12 |
| 13/13b | Choose for me | 13/10, 13/12, 13/13, 9i/7b |
| 13/14 | The setup works for everybody: by keyboard, by voice, in large letters | 13/10, 13/11, 13/12b, 13/12c, 13/13, 13/13b |
| 13/15 | Watch people who have never seen it, and mend where they stop | 13/14 |
| 13/16 | Attack the setup, and ask the owner | 13/15, needless/19 |
| 14/1 | Draw add-ons, and write down who could misuse them | 14/3 |
| 14/2 | Named places in the window where an add-on can stand | |
| 14/3 | Add-ons without code: put in, switch off, take out | |
| 14/5 | Add-ons with a page of their own, behind glass | 14/2, 14/4 |
| 14/5b | Small pieces for a conversation, ready made and your own | 12/15d |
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
| tools/12b | Switch tools, skills and plug-ins on and off for all, a project or one chat | tools/12, 12/15d |
| tools/13 | Attack outside tools, prove them, and ask the owner | tools/12 |
| tools/13b | | tools/6, tools/7, tools/9, tools/10, programs/3b |
| tools/14 | | 6c/26, 6c/29, 9h/22, 9i/6 |
| tools/15 | | tools/14 |
| tools/16 | | tools/15 |
| tools/17 | The library of skills in the window | tools/16 |
| tools/18 | | tools/4, tools/13, tools/17 |
| tools/18b | "Find more": the stores of all AI companies in one place | tools/18, tools/9 |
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
| programs/10 | | 1b/18b |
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
| runs/16 | The Mac's app as the window of a home on a server | runs/15, runs/1b, 13/12c |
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
| guide/1 | Bring the plan for the guide up to date, and draw what is missing | nothing |
| guide/4 | Read how a screen works right beside it | |
| guide/6 | Write an article for every screen, and notice when one gets old | guide/2, 1b/18b |
| guide/7 | The guide on the phone | 2/10, guide/2 |
| guide/8b | Agents look Nonlinear up in the guide instead of guessing | guide/2 |
| guide/9 | | guide/8b, finding/5 to 7 |
| guide/9b | A chat points at what would help right now, if you want | guide/8b, 13/1b |
| guide/9c | Check every article of the guide against the app, for the first time | nothing |
| guide/9d | Try every article by hand in the finished app, at the very end | needless/1 to 18, 13/15, guide/9c |
| guide/10 | Prove that the guide helps somebody who is new | guide/2 to 9, guide/9c |
| watching/1a | Bring the plan for helpers and background work up to date, and draw what is missing | nothing |
| watching/1b | Try out which engine can show pages to an agent | nothing |
| watching/1c | Try the small browser in ten short tries of two minutes | watching/1b |
| watching/4 | Show the app and its controls in the shared pane | watching/3a, 11/11 |
| watching/4b | Sign in with the phone's passkey by QR code | watching/4 |
| watching/6 | Check browser safety and the cost of watching | watching/5, watching/3b |
| needless/1 | Plan cycles of any length, and correct templates and project updates later | nothing |
| needless/2 | Undo what you have just added, and restore two things in one step | nothing |
| needless/3 | Withdraw a question, line up work for an agent, and snooze without ending a claim | nothing |
| needless/4 | Change fields and types later, and edit issues of several teams together | nothing |
| needless/5 | Find, copy and answer in chats and rooms without loading them by hand first | 12/15d |
| needless/6 | Ask for any number of canvas versions, and move a canvas | 8/10, 8/19 |
| needless/7 | Every picker finds every issue, also finished and older ones | nothing |
| needless/8 | Move pages between projects, prove a line with several files, and lift single limits | nothing |
| needless/8b | Read, quote and search code to the end, and lift limits on keys and repositories | nothing |
| needless/10 | Switch the AI of a chat that works in a project | 12/15d |
| needless/11 | Share a project between teams, and move it to another one | needless/2, needless/4 |
| needless/12 | Rename an issue ID prefix, and keep every old ID | nothing |
| needless/13 | Choose what agents may change in Nonlinear | nothing |
| needless/14 | Send pictures and files in chats on a Claude or Codex plan | needless/10 |
| needless/15 | Let a chat work in a project's main folder | needless/10 |
| needless/16 | Ask the owner when Codex wants more rights | needless/10, 12/15d |
| needless/17 | Turn on Ultrafast where its price is said | 12/8 |
| needless/18 | Edit files in the main copy if the owner says so | nothing |
| needless/19 | Look for needless rules once more, over the whole app | needless/1 to 18, 13/15 |

## What "done" means, and questions

Each task has a heading of its own. The first answer is the pick.

### 1a/2

- For: Whether hooks can tell Nonlinear about sessions in the Claude app and in Codex is known from trying it, not from guessing.
- Done: A session in the Claude desktop app is seen or not seen by its hooks, and the note says which.
- Done: It is written down whether a session in Codex keeps its number after it was shortened or cleared.
- Done: It is written down whether approved hooks run in `codex exec`.
- Done: The owner has opened one session in each of the two programs for this.

### 1a/16

- For: Real agents, not only stand-ins, show that they can take an issue, work on it and finish it.
- Done: The owner has asked a real Claude session to take the next issue, and it commented on it and finished it, with each step in the history.
- Done: The owner has done the same with a real Codex.
- Done: Nonlinear was closed while an agent worked, and the agent carried on.
- Done: What happened is in `docs/notes/stage-1a-results.md`.

### 1b/7

- For: The app on the Mac survives what happens to it on an ordinary day: closing, sleep, and a disk that is pulled out.
- Done: The link for `non` has one fixed place, `~/.local/bin/non`. Keep the line to copy for another shell. No location picker is offered.
- Done: Opened, closed and opened again from the Dock, the menu bar and Spotlight, it comes up each time.
- Done: ⌘Q, signing out and in, and ten minutes of sleep lose nothing.
- Done: A disk with the data folder is pulled out, and the window says so and goes on after "Try again".
- Done: Two starts at once give one app.
- Done: An agent signs on from a folder in Documents, on the Desktop and in iCloud Drive.
- Done: What happened at each try is written down.

### 1b/9

- For: The owner sees all issues as a list or a board, and it stays quick with thousands of them.
- Done: Every filter works by itself and two together: status, who has it, owner, priority, label, project, area, type, due and flag, also as "is not" and "has none".
- Done: Issues can be grouped by status, who has it, project, priority, label group, area and parent.
- Done: Issues can be put in order by hand, by priority, by when they were made, changed or due, and by title.
- Done: Stuck issues are a group of their own at the top of a list, and on a board they stay in their column with a red edge.
- Done: A press that moves less than 6 pixels is a click and not a drag.
- Done: A card can be moved with the keyboard, and VoiceOver says where it is.
- Done: The list and the board show the real issues from the server, and none that are made up.
- Done: All other tests that the plan names for this task pass, too.

### 1b/10

- For: The owner reads and changes everything about one issue on one page, and nothing they wrote is lost there.
- Done: The shared “Who does it” picker is used for giving an issue to an agent.
- Done: When two people have edited the description, both texts are shown, and neither is lost.
- Done: An open question stands on top and is answered right there, and an issue that waits for the owner's check has "Accept" and "Send back".
- Done: A stuck issue says why, and "It isn't stuck any more" can be undone.
- Done: With two texts of a description there is a third way, "Put both in, and I'll tidy it up", and Enter alone picks none.
- Done: Relations, sub-issues and the parent can be added and taken away, each in the window's own words.
- Done: The page says who has the issue, since when, and when they were last heard, with "End claim" and "Give it to…".
- Done: The page shows and changes the real issue, and none that is made up.
- Done: All other tests that the plan names for this task pass, too.

### 1b/11

- For: Writing an issue down and finding one again takes a few keys, and nothing that was typed is lost.
- Done: Likely duplicates show while the title is typed, and one press opens them.
- Done: A draft survives closing the window, quitting the app and a crash, and there can be several.
- Done: A draft that is thrown away can be put back as long as the word about it shows.
- Done: ⌘Enter creates, with "Create another".
- Done: ⌘K offers everything that the current screen can do, "Show the history" and the trash among it, and finds issues.
- Done: Every shortcut in the list that `?` shows works, none is used twice on the same screen, and none fires while someone types.
- Done: A new issue is really saved, and search looks through the real ones.
- Done: All other tests that the plan names for this task pass, too.

### 1b/12

- For: Whatever waits for the owner is in one place, and an agent hears what the owner said.
- Done: Each line in the inbox is written in the same change as what it is about.
- Done: What the owner does writes no line in their own inbox.
- Done: Five lines of the same kind about one issue within ten minutes become one line with a count.
- Done: The owner chooses which kinds make a notice on the Mac. At first these are questions, stuck issues, what needs a check, and news from Nonlinear itself.
- Done: An agent is told once, at its next command, when the owner commented on its issue, when somebody ended its claim, and when it was given an issue.
- Done: A question can be answered by choice, in own words, and by keyboard alone, and each choice shows its explanation.
- Done: "Waiting on you" and the inbox show what is really there.
- Done: All other tests that the plan names for this task pass, too.

### 1b/13

- For: The owner sets up teams and projects in the window, and sees what all agents share as knowledge.
- Done: The shared “Who does it” picker is used for choosing the one agent who leads a project.
- Done: A team's statuses can be renamed, added, hidden and put in order, and one that can't be hidden says why.
- Done: Labels and their groups can be made, colored, joined and thrown away, and each says how many issues wear it.
- Done: A project can be made, changed and thrown away. Each change is saved at once, and the trash lists what goes along.
- Done: "How to work here" is edited on the project, and stands in the next brief that an agent gets.
- Done: The shared brain shows decisions, rules and what agents learned, each with its source and who used it last.
- Done: "My issues" has its line in the sidebar and shows what the owner owns, flagged or filed.
- Done: All these screens show and change real data.
- Done: All other tests that the plan names for this task pass, too.

### 1b/14

- For: The owner looks at what agents made, a picture, a film or a text, without leaving Nonlinear.
- Done: Files are added by dropping, pasting and choosing, several at once, with progress and a way to stop.
- Done: A file with the same name becomes a new version, and the old one stays.
- Done: Pictures, PDF files and texts are shown, with every version.
- Done: An SVG with a script and an HTML page are shown as text, and nothing in them runs.
- Done: A text of 50 MB shows its first part and says so.
- Done: Films and sounds play on their own page, in a check and in a comment, and never by themselves.
- Done: Files that agents really added are shown, and new ones are really saved.
- Done: All other tests that the plan names for this task pass, too.

### 1b/15

- For: Nothing that somebody does in Nonlinear is final: it can be seen, taken back, and fetched out of the trash.
- Done: ⌘Z takes back the last thing done in this window, and says what.
- Done: A change that an agent made can be undone from the history.
- Done: The history of everything opens from the menu of All issues and can be filtered by who did it.
- Done: If something has changed since, undoing shows both values, with "Keep what's there" and "Put back the old one".
- Done: The trash has a line in the sidebar right above Settings, without a number, and opens from the menu of All issues and from ⌘K, too.
- Done: Emptying the trash removes only what the owner ticks, says until when backups still have it, and needs the word "remove" typed.
- Done: ⌘Z works on every screen with real data.
- Done: All other tests that the plan names for this task pass, too.

### 1b/16

- For: The owner sees which agents there are and on which AI account each works, and hooks go in without breaking anything.
- Done: The shared “For” picker is used for crew settings that apply to agents.
- Done: Each AI account shows whether it is signed in, signed out or not there. One that doesn't answer within 3 seconds is "Unknown".
- Done: The e-mail address in a program's answer is never passed on, logged or kept.
- Done: A program that `non run` starts for a crew member uses that member's account.
- Done: Hooks are added to a file without touching what is there, a copy of the old file is kept, and taking them away gives back the same bytes.
- Done: A settings file that isn't valid JSON is left alone, and the page says so.
- Done: The screens show the real crew and the real accounts.
- Done: The owner has added the hooks for one real program on this Mac and opened a session, and it showed up.
- Done: All other tests that the plan names for this task pass, too.

### 1b/17

- For: Somebody who starts Nonlinear for the first time is asked little, and work can be brought back from a backup.
- Done: The first start asks for the owner's name, a team, a second backup folder and a first crew member. All but the name can be left for later.
- Done: If the app can't tell whether iCloud Drive is on, "Another folder" is picked beforehand.
- Done: Looking into a backup opens a second window with a bar that says so, and nothing in it can be changed.
- Done: Agents never find a backup that is only being looked at.
- Done: Putting a backup back makes a new backup first and keeps the present data in a folder beside it, and every agent is told at its next command.
- Done: The question before a backup is put back counts what it doesn't have and says how many agents are at work.
- Done: The page of the backups is in the window and shows the real ones.
- Done: All other tests that the plan names for this task pass, too.

### 1b/18

- For: An issue moves by itself with its pull requests, for the repositories that a team has chosen.
- Done: A pull request with an issue's ID in its branch or title is tied to that issue.
- Done: "Fixes" with an ID in the description ties them too, and only mentioning the ID doesn't.
- Done: Opening a pull request moves its issue to review.
- Done: Merging it finishes an issue whose lines are proven, and one with a line unproven waits for a check.
- Done: Closing it without merging moves the issue back.
- Done: With two pull requests, the issue is finished only when both are merged.
- Done: The page where a team's repositories are chosen shows the real ones, and what is chosen there is followed.
- Done: All other tests that the plan names for this task pass, too.

### 1b/18b

- For: The owner sees how much of each AI plan is left before it runs out.
- Done: Tokens and At API prices switch the total, daily bars, daily table and breakdown together. Agent, program, account, model and issue show prices and match the same totals and dates.
- Done: The account table shows tokens, API cost and an optional monthly plan price. Press a price to edit it. Show the multiple for the period without printing a prorated dollar amount.
- Done: All seven periods, including custom dates, survive pinning and reopening. Each compares the preceding period of equal length.
- Done: Each group uses rates for the day, including the cheaper Read again rate. Show dated company prices for Anthropic, OpenAI, Google, xAI, Moonshot, DeepSeek, Z.ai and Meta, or mark the OpenRouter fallback.
- Done: No price known keeps the tokens and names the missing model at the sum. Readable Claude and Codex files and direct key reports count once. Other programs say Not counted and why.
- Done: Spent with keys names the estimated part. Included in your plan and At API prices stay distinct. The two totals never add together. The i explains that the comparison was not paid, with no savings claim.
- Done: The page shows each allowance of Claude, Codex and Antigravity by itself: five hours, a week, one model alone, and paid credits.
- Done: More than 100 percent used shows as used up, and a limit that is new to Nonlinear shows with the name it came with.
- Done: A company that never tells what is left is named so, instead of a number.
- Done: An answer in a new form says "Claude answered in a way Nonlinear doesn't know yet", and never a wrong number.
- Done: If asking for the numbers ever uses a model, asking stops at once and the page says so.
- Done: No e-mail address, name or account number is passed on, logged or kept.
- Done: The page shows real numbers.
- Done: All other tests that the plan names for this task pass, too.

### 1b/19

- For: Before the owner relies on the window, it is tried hard: many windows, many issues, long days, and people without a manual.
- Done: With ten windows side by side, each of 200 changes shows in all of them within 1 second, also in windows that were covered for 20 minutes.
- Done: With 5,000 issues the app opens on the board within 1 second, ten times in a row, and dragging a card has no frame over 32 ms.
- Done: The owner has found, moved, answered and undone things on a test copy without a manual, and each place where they stopped is written down.
- Done: Every screen can be used from start to end with the keyboard alone.
- Done: Every screen works with the widest font in the smallest window.
- Done: The app has run for 8 hours with 10 agents' programs, two sleeps and one disk that was pulled out.
- Done: The results are written down, also what wasn't tested, such as other Macs and older macOS.
- Done: The owner has used the board, an issue and "Waiting on you" with VoiceOver.

### 1b/20

- For: Nonlinear follows the work on itself, and from here on an upgrade never loses anything.
- Done: Cut off at any moment, an upgrade leaves the old version or the new one, and one copy from before it.
- Done: With an agent as the reviewer, the shared “Who does it” picker chooses only among agents eligible under “Who checks an agent’s work”.
- Done: "Who checks an agent's work" has its four choices, for a team, a project and a type of work, and the nearest one counts.
- Done: An older app refuses a newer database in plain words.
- Done: The owner has opened the release app on their Mac, chosen a second backup folder off the Mac, and added the crew.
- Done: Every open task of the plans is an issue in it, brought by `scripts/bring-plans.py`. It ran in a test copy first, and the owner has seen the board there.
- Done: A backup from the same day was put back into another folder, and is the same.
- Done: `AGENTS.md` says how an agent finds its work with `non`.
- Done: The first file of the tables never changes again, and a test holds its checksum.

### 1c/1

- For: What Linear gives out, and how fast, is known from a trial before anything is built on it.
- Done: A small program asks for the key in the Terminal without showing it, keeps it in memory only, and writes a file with nothing but numbers and yes or no.
- Done: The owner has made a key in Linear that can only read, for one team, has started the trial with it, and has taken the key away afterwards.
- Done: What was found out is written down without names or contents from Linear.

### 1c/3

- For: Everything that came from Linear is kept with where it came from, so that bringing it again changes nothing.
- Done: An issue can be in a project of any of its teams and in no other. It stays there if the project loses the team.
- Done: A database from the version before upgrades and says the same afterwards.
- Done: An issue that is emptied from the trash leaves no word of itself, also not in what was kept from Linear.
- Done: Nothing imported can be undone, and the history says so.
- Done: A person's name from Linear shows wherever an author does, and is never taken for a crew member with that name.
- Done: Bringing the same part twice changes nothing.
- Done: A record that has changed in Linear since is brought up to date.
- Done: All other tests that the plan names for this task pass, too.

### 1c/4

- For: Issues, projects, comments and people from Linear look in Nonlinear as if they had always been there.
- Done: Translating the same data twice gives the same database.
- Done: A project of two teams is one project.
- Done: A status with a name that Nonlinear uses, too, is there once.
- Done: A title that Nonlinear wouldn't take is changed into one that it does.
- Done: An agent that wrote with the owner's Linear account isn't taken for the owner.
- Done: A child that comes before its parent finds it, and a circle of parents is broken up.
- Done: A relation to an issue of a team that wasn't copied becomes a link.
- Done: All other tests that the plan names for this task pass, too.

### 1c/5

- For: The owner can try everything on a copy of their Linear data, and agents don't mistake it for the real board.
- Done: The owner can try things in it, and agents can't change anything at first, whatever key they have.
- Done: With "Agents may work in it, too" they can, each under its own name and only in the copy, and not a second after it says "No".
- Done: `non --practice claim` is refused with words that say how to work on the real board.
- Done: "Practice" and the real board run at once and never mix, also when both have an issue with the same ID.
- Done: The bar on top says "Practice" and whether it is filled with a copy from Linear or with made-up issues.
- Done: If the app is closed during a run, the run goes on when it is opened again.
- Done: The key for Linear is kept in the Keychain only, and is found in no file, log, database or answer.
- Done: All other tests that the plan names for this task pass, too.

### 1c/6

- For: The owner can believe that nothing was left behind in Linear, because it is counted a second time in another way.
- Done: Linear's side is counted anew after the copy, and never taken from what was fetched.
- Done: Comments are counted in another way than they were fetched, so that a list that leaves some out is found.
- Done: The number of issues is also held against the number that Linear itself gives for the team.
- Done: A comment that is taken out of the copy is found and named.
- Done: Something that was made in Linear while the copy ran is listed as changed meanwhile, and not as missing.
- Done: Something that Nonlinear refused is listed as missing, with the reason.
- Done: What is in Linear's trash is counted apart.
- Done: All other tests that the plan names for this task pass, too.

### 1c/7

- For: The owner starts the copy of their Linear data from the window, and checks by eye that it is right.
- Done: The whole way can be gone with the keyboard.
- Done: The page has no field for the key and never gets it back, and "Forget the key" takes it out of the Keychain.
- Done: A run that is interrupted can go on.
- Done: Running it again warns that whatever was tried out in the copy will be lost.
- Done: "Compare 20" picks 20 issues by chance, shows each with a link to it in Linear, and keeps "Right" or "Wrong" with a note.
- Done: The owner has made the first real run with one team.
- Done: The owner has compared 20 issues, and each "Wrong" was mended in the translation.

### 2/1

- For: Every screen of the phone is drawn and has the owner's yes before it is built.
- Done: The plan is read against the code of the finished window, and corrected.
- Done: What the threat model asks for is drawn: canceling a phone, mail that waits, and pairing again.
- Done: The owner has said yes to each group of drawings.

### 2/3

- For: What Apple and WebKit don't document is tried on a real iPhone before the phone's app relies on it.
- Done: The questions that can be tried on this Mac without internet are answered, and the answers are written down.
- Done: The owner has said yes or no to an empty test page on the internet, and to test notices from the Mac to Apple.
- Done: The owner has tried the rest on their iPhone from the Home Screen, and what happened is written down.
- Question 1: May an empty test page go on the internet in the first week of the phone? It has no data and no way in.
- Pick: Yes, put it up
- Choice: No, find out on the day it goes live
- Because: An iPhone allows the camera, notices and keeping a key only on a secure address, and whether it keeps the key for weeks can only be seen after weeks.
- Question 2: Which Cloudflare account does the phone use?
- Pick: One on the free plan, with nothing else in it and no card
- Choice: An account that I have already
- Because: Everything in one account shares the same limits, and without a card nothing can be billed by mistake. Only you can make it.

### 2/4

- For: The owner decides what they hear about, and reads in a minute what happened while they were away.
- Done: The owner follows whatever they made, own or wrote on.
- Done: With "Everything" they hear of each comment, each finished issue and each new one.
- Done: With "Nothing" they still hear of a question to them.
- Done: What is set on an issue counts more than what is set on its project.
- Done: "While you were away" leaves out what the owner did and mere signs of life.
- Done: It starts where the owner last looked, on any device.
- Done: "Notices at night" is off at first, and holds back notices only and never a line of the inbox.
- Done: All other tests that the plan names for this task pass, too.

### 2/7

- For: The phone gets only what it needs, and what it sends back counts exactly once.
- Done: Changes sent one after the other give the phone the same as a fresh copy of everything.
- Done: The phone sees why an issue waits for the owner's check.
- Done: What goes to the phone at once never gets bigger than its limit.
- Done: The phone can do what is on its list and nothing else.
- Done: Each phone has its own setting for how much text it gets.
- Done: A message from the phone that was taken once is never taken again.
- Done: A message from the phone and what it does are saved together or not at all.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: How much text goes along to the phone at first? You can change it any day.
- Pick: All open work
- Choice: Questions and titles only
- Because: Without the text you can't judge a question on the phone. Titles alone leave less on a lost phone.

### 2/8

- For: Only a phone that the owner said yes to gets in, and whatever carries the messages can't read them.
- Done: Over a simulated day the Mac sends no more often than planned, and slows down at the share of the allowance that was chosen.
- Done: A pairing picture no longer works after 5 minutes, after one use, and after a new one was made.
- Done: If two phones answer to one picture, neither is paired and the owner is told.
- Done: No agent's key can pair, cancel or forget a phone.
- Done: Before the owner's yes a phone gets nothing but the check that both show the same digits.
- Done: After "No" nothing of that phone's messages stays on the internet.
- Done: A phone can be canceled with the internet off, and its box on the internet is closed later.
- Done: All other tests that the plan names for this task pass, too.

### 2/9

- For: The phone opens and shows what it knows, also in a tunnel.
- Done: Opened in Safari, the page only explains how to add it to the Home Screen, and never scans.
- Done: The phone shows no digits before it could open its own answer from the Mac.
- Done: If the phone's first message is held back or replaced on the way, nothing is shown.
- Done: Closing the phone's app in the middle of pairing and opening it again goes on with the same pairing.
- Done: The phone asks for a whole new copy only if a part is really missing.
- Done: If phone and Mac have versions that don't fit, the phone asks for an update.
- Done: No button is turned off because the Mac sleeps.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: You answer on the phone and leave the app within the five seconds in which it can be taken back. What happens to the answer?
- Pick: It is sent then
- Choice: It waits until I open the app again
- Because: Else an agent may wait for hours.

### 2/10

- For: The owner answers, checks and files from the phone.
- Done: Pairing works by the picture, by a photo of it and by pasting, each with the digits.
- Done: A question can be answered by choice and in own words, and "That's not what I said" opens it again.
- Done: "Accept" and "Send back" stand where the proof can be seen.
- Done: "Go through all" leads from one to the next and ends in words.
- Done: Search looks through what the phone holds, and says what it doesn't hold.
- Done: The screens show the real board, and none that is made up.
- Done: The owner has used them on a real iPhone.
- Done: All other tests that the plan names for this task pass, too.

### 2/10b

- For: Whatever has to be connected, the owner is led there one step after the other, and never asked for something that isn't explained.
- Done: Every guide can be read from start to end, and every step in it has all it needs.
- Done: Every button in a guide leads somewhere, and every check and action behind it is there.
- Done: Every connection stands in its group on the page.
- Done: Every connection has a guide, or the page says that it has none yet.
- Done: A key or a password is only ever asked for by the app itself, never by an agent.
- Done: A green tick shows only after a look that worked.
- Done: The part in the server and the app's own box for a key are built.
- Done: All other tests that the plan names for this task pass, too.

### 2/10c

- For: The owner connects a phone, and Cloudflare if it is needed, without knowing beforehand how that works.
- Done: The key that Cloudflare is asked for has one right only.
- Done: The key is gone after the last step that needs it.
- Done: Whoever stops halfway with a key at Cloudflare is told to take it away.
- Done: Each answer that Cloudflare can give is explained in plain words.
- Done: A program that was only half put up is used by nothing.
- Done: Another program in the same account is named and left alone.
- Done: A step that needs the owner's yes first says so.
- Done: All other tests that the plan names for this task pass, too.

### 2/10d

- For: The owner signs in to their AI programs and to GitHub by the companies' own ways, led step by step.
- Done: Claude, Codex, Antigravity and GitHub each go from "Not on this Mac yet" to "Works" in the guide.
- Done: The guide can be stopped at each step and goes on there.
- Done: A second account of the same company can be added under its own name.
- Done: A paid key, a sign-in that ran out and a version that is too old are each explained in words, and none of them gets a green tick.
- Done: The tests use made-up programs. None starts a real one or signs in.

### 2/11

- For: The owner sees at the Mac which phones get in, takes one away, and decides what they hear about.
- Done: The page Phones and other devices shows each phone, when it was last here, what it may do, and how much of the day's allowance is used.
- Done: Canceling a phone lists what came from it, with "Undo" where there is one.
- Done: What to do about a lost phone when the Mac isn't near stands on the page before it is needed.
- Done: "Add a phone…" opens the guide for a phone right there.
- Done: The picture for pairing hides itself after 5 minutes or when the window is no longer in front.
- Done: The inbox has "What matters" and "The rest", and each kind can be moved from one to the other.
- Done: If the files of the phone's app on the internet aren't the owner's own, sending and taking stop, and the page shows what differs.
- Done: All other tests that the plan names for this task pass, too.

### 2/12

- For: The owner's phone says when an agent needs them, and gives away nothing on its lock screen.
- Done: Each kind of notice has its own sentence with a name, and at first never a word of a title, a question or a comment.
- Done: "Also the title" adds the title only, and "Only that something waits" leaves out the name, too.
- Done: Notices are on at first for a question, a stuck issue, a check that waits for the owner, and a backup that failed.
- Done: Once "Notices at night" is on, it holds all of them back, and in the morning one says how many are still open.
- Done: Five notices within a minute become one.
- Done: Nothing goes to the phone while the owner uses the window, unless it is still unread after 2 minutes.
- Done: Something that was answered meanwhile isn't sent.
- Done: All other tests that the plan names for this task pass, too.

### 2/13

- For: The phone is tried hard on this Mac before the owner is asked to go live.
- Done: The phone opens without internet, gets answers to the agent in time, loses none of 200 changes over a bad connection, and is shut out once it is canceled. Each was tried 20 times with its parts stopped at random moments.
- Done: A stand-in for the internet that repeats, drops, swaps and delays messages, or gives back yesterday's, can't fool the phone or the Mac.
- Done: 24 simulated hours of a busy day use less than 30 percent of the free allowance.
- Done: A made-up word that stands in an issue is found nowhere on the internet's side, in no log and in no notice.
- Done: The results are written down, also what stand-ins can't show.

### 2/14

- For: Strangers with bad intentions have been played before the phone goes on the internet.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The packages are checked for known holes, and so is what is really in the built files.

### 2/15

- For: The owner's real phone works, and nothing went on the internet without their yes.
- Done: One page says what will be reachable, what the attack found and what was done, what stays open, and how to switch it off.
- Done: The owner has said yes to that page in their own words. Without it nothing goes live.
- Done: The owner has looked in Cloudflare that the plan is free, no card is on file, and sign-in needs two steps.
- Done: The owner has gone through the guide for Cloudflare, and has paired, used and canceled a phone, first with a test copy and then for real.
- Done: The owner has switched phones off once and on again.
- Done: Looked at from outside, there is no answer without a key, no log and no preview address.
- Done: The phone was used for one full working day.
- Done: The results are written down, and it is looked at after 7, 14 and 30 days whether the phone still had its data.

### 3/1

- For: How GitHub and git really behave is known, and the missing screens are drawn, before the rest is built.
- Done: The plan was read against today's code and corrected.
- Done: One real answer to each question that Nonlinear asks GitHub is saved for the tests, without real names.
- Done: What no documentation says was tried, and the result is written down.
- Done: The screens that are missing are drawn.
- Done: The owner has looked at the drawings and answered the questions that are open.

### 3/2

- For: The owner can trust the word "Clean" on a pull request.
- Done: A pull request is "Clean" only if its checks, reviews, threads and conflicts are all fine.
- Done: What isn't known never counts as fine.
- Done: It takes more than one look before a pull request is called clean.
- Done: After a new commit all of it is looked at anew.
- Done: A check that was skipped or is neutral counts as passed. One that was canceled or is out of date doesn't.
- Done: A pull request without checks is "Not known", unless the team has said that this is fine.
- Done: A thread that is still open counts, also when its lines have changed.
- Done: All other tests that the plan names for this task pass, too.

### 3/3

- For: Nonlinear knows how pull requests stand and never uses up what GitHub allows.
- Done: Ten repositories with thirty open pull requests each use about ten points of GitHub's allowance a minute.
- Done: Only the known kinds of questions are ever sent to GitHub.
- Done: Every open pull request is found, also when there are many.
- Done: A merge while the Mac slept is seen.
- Done: The list of files is asked for only once for each commit.
- Done: Half an answer from GitHub counts as no answer.
- Done: When GitHub says to wait, Nonlinear waits as long as it says.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Which repositories can be chosen for a team?
- Pick: All that I may open, also those of an organization
- Choice: Only my own
- Because: Nonlinear only sees what your own GitHub sign-in sees anyway.

### 3/4

- For: An issue is called done after a merge only if its checks show what "done" asks for.
- Done: A merge ticks only those lines that its checks prove.
- Done: Only the checks of the commit that was merged count.
- Done: A check that ends after the merge still finishes the issue.
- Done: An issue that an agent calls done before the merge waits for the merge.
- Done: An issue without a pull request needs somebody's check.
- Done: An approving review on GitHub isn't taken for a check in Nonlinear.
- Done: A merge into another branch than the main one doesn't finish an issue.
- Done: All other tests that the plan names for this task pass, too.

### 3/5

- For: An agent starts work and opens its pull request with two commands, and hears if somebody works on the same files.
- Done: Two pull requests that change the same files are noticed, by the files that they really change.
- Done: That also counts if nobody has the issue any more.
- Done: A file that got another name counts under both names.
- Done: Two teams that share a repository are compared, and two repositories never are.
- Done: Files that tools write, such as package-lock.json, make no warning by themselves.
- Done: Each of the two agents is told once.
- Done: 200 pull requests with 300 files each take under 100 ms.
- Done: All other tests that the plan names for this task pass, too.

### 3/6

- For: The owner sees which of the many copies of a repository can go, and why the others stay.
- Done: A worktree whose work was merged and whose branch is gone can go.
- Done: A commit that was made after the merge keeps its worktree.
- Done: A worktree that lies inside an ignored folder of another one keeps the outer one.
- Done: The owner's own git settings change nothing about the answer.
- Done: A folder counts as a cache only if the mark in it is written exactly right.
- Done: Folders with odd names are shown with their whole name.
- Done: Looking at the list changes nothing in any repository.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: What may vanish together with a finished worktree without asking you?
- Pick: Only what tools can make again
- Choice: Nothing, always ask
- Choice: I will name more folders
- Because: That is `node_modules`, `.DS_Store` and folders with the usual mark for throwaway files. Anything else keeps the worktree.

### 3/7

- For: Old worktrees go away without anybody losing a line of work.
- Done: Only the worktrees that the owner ticked are removed.
- Done: The branch and what was stashed stay.
- Done: A commit that only this worktree knew gets a name, so that it can be found.
- Done: A worktree that was removed can be brought back as it was.
- Done: If git takes away the names under which Nonlinear keeps such commits, somebody is told.
- Done: A file that was written after the list was made keeps its worktree.
- Done: If the app is stopped at any step, nothing is lost.
- Done: All other tests that the plan names for this task pass, too.

### 3/8

- For: Issues that people file on GitHub arrive in Nonlinear, and only what the owner chose goes out.
- Done: An issue by a stranger on GitHub waits in triage.
- Done: An issue by somebody whom the owner trusts comes in at once.
- Done: Nothing goes out to GitHub unless the issue is marked for it.
- Done: A change on one side goes to the other.
- Done: If both sides changed, neither text is lost.
- Done: What Nonlinear sent doesn't come back as something new.
- Done: Each thing is sent once, also if the app stops while sending.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Which repositories keep their issues in step with GitHub at first?
- Pick: None. I turn it on where strangers report things
- Choice: All of them, from GitHub to here
- Because: It makes sense for a public project. Both ways needs a yes of its own for each repository.
- Question 2: GitHub has one name for you and all your agents. What stands at a comment there?
- Pick: "From your account"
- Choice: A line with the agent's name below each comment
- Because: The second way makes the names of your agents public.

### 3/9

- For: The owner sees from the issue whether its pull request can be merged, and what holds it back.
- Done: Each state and its reason show in words and with a mark, and VoiceOver reads them out.
- Done: "Clean, ready to merge" turns into "Not known for 6 minutes" by itself when GitHub can't be reached.
- Done: There are filters for "Ready to merge", "Checks failed", "Threads to answer" and "Conflicts".
- Done: Links to a preview open in the browser only.
- Done: A link between an issue and a pull request can be made and taken away by hand.
- Done: A pull request from outside is marked as such.
- Done: The owner has said yes to the drawing of each part before it was built.
- Done: All other tests that the plan names for this task pass, too.

### 3/10

- For: While a team moves over from Linear, no agent works on the wrong board.
- Done: A team that hasn't moved notices nothing.
- Done: For a team that has moved, the old command leads to `non`.
- Done: While a team moves, its issues can be read, and changes wait.
- Done: A pause that somebody forgot ends by itself.
- Done: If Nonlinear is closed, a team that has moved never goes back to Linear.
- Done: A command with IDs of both boards is refused.
- Done: Putting the switch in and taking it out again leaves each file exactly as it was.

### 3/11

- For: A team can leave Linear in one go, and come back if something is wrong.
- Done: The rehearsal and the real move run the same steps.
- Done: Nobody sees or works on a team while it is still arriving.
- Done: What changed in Linear meanwhile arrives, too.
- Done: A second start after a stop doubles nothing.
- Done: One missing comment stops the move.
- Done: An issue that somebody had comes along and waits for that agent.
- Done: The owner has said yes to one page with the report, who has what and the open questions, and has typed the team's prefix.
- Done: All other tests that the plan names for this task pass, too.

### 3/12

- For: What Nonlinear says about pull requests is held against GitHub itself, for a whole day.
- Done: A pull request in a throwaway repository fails, passes, gets a thread, conflicts and is merged, and each shows within 2 minutes, never with a wrong "Clean".
- Done: A day with the real repositories uses under 1,500 points an hour, and 20 pull requests picked by chance match GitHub's own page.
- Done: A real session of each program has gone from claim to merge by `non start` and `non pr`.
- Done: The results are written down, also what wasn't tested.
- Done: The owner has said yes to the throwaway repository on GitHub.
- Done: The owner has ticked the first three worktrees that can go, has brought one back, and only then removed the rest.

### 3/13

- For: The first team works on Nonlinear alone, and the way back to Linear was tried beforehand.
- Done: The way in and back was rehearsed with the real choices, and each step was timed.
- Done: The team's other ways into Linear are closed.
- Done: The owner has said yes on that day, and the team has moved.
- Done: In the first hour each live claim was heard from, and one issue was claimed, finished and merged.
- Done: A week later the owner has said whether the team stays or goes back.
- Question 1: Which team moves over from Linear first, and when?
- Pick: The smallest, once Nonlinear has carried its own work for two weeks
- Choice: Another team, which I will name
- Choice: None for now
- Because: What goes wrong then goes wrong with little work, and there is a way back.

### 4/1

- For: The owner has seen every screen of this part before it is built.
- Done: The Appearance page is drawn.
- Done: The other screens are held against what the plan names, and what was missing is drawn.
- Done: Every drawing was looked at in both window sizes, and its text can be read on its ground.
- Done: The owner has said yes or no to each group of drawings.

### 4/2

- For: What the Mac really does with tabs, the menu bar and fonts is known before anything relies on it.
- Done: Each question of the plan's table has an answer that was seen, not read: shortcuts from any app, a small window over full screen, fonts, a big table, dragging, the map, the menu bar and tabs.
- Done: Where something doesn't work, the plan has the other way in its place.
- Done: The notes are in `docs/notes/stage-4-trial.md`.

### 4/3

- For: An issue can be planned for a day, or be out of sight until a day, and everybody sees what it waits for.
- Done: An issue can't be due before it starts.
- Done: The dates of several issues change together or not at all.
- Done: Each row names everything that the issue waits for.
- Done: An issue that the owner snoozed isn't offered by `non next`.
- Done: Claiming a snoozed issue is refused, with the day until which it sleeps.
- Done: An issue that somebody has can only be snoozed if their claim ends.
- Done: An open question on a snoozed issue stays in "Waiting on you".
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Should an issue that you put away come back early when something happens on it?
- Pick: Yes, with a line in the inbox that says why
- Choice: No, only on its day
- Because: Else an answer could lie there until the day comes.

### 4/4

- For: The owner keeps on an issue whatever they need, such as a price or a color, without waiting for a new version.
- Done: Each kind of field takes only what fits, and says what does.
- Done: A name for a field is there only once, for one team and for all teams together.
- Done: An agent may fill in a field on an issue that nobody else has.
- Done: An agent never writes over a value that the owner set.
- Done: An agent sees the fields when it looks at an issue and in its brief.
- Done: A field that is closed to agents can be read by them and not changed.
- Done: If two agents add a choice at the same time, both stay.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May agents fill in the fields that you made yourself?
- Pick: Yes, with a switch at each field, and never over a value of mine
- Choice: No
- Because: Agents often know the value. What you set stays.

### 4/5

- For: A view that the owner made once is there again by its name, for them and for agents.
- Done: The window and the server find the same issues for the same view.
- Done: A view that says "today" moves on with the day.
- Done: An agent can list a saved view by its name.
- Done: A view with a label that is in the trash says so.
- Done: A view from a newer version is shown and never written over.
- Done: A favorite of something in the trash hides, and comes back with it.
- Done: The favorites in a folder stay when the folder is taken away.
- Done: All other tests that the plan names for this task pass, too.

### 4/6

- For: What the owner makes of the app's look is kept, is in every backup, and can't be changed by an agent.
- Done: The present theme, font and row height become a look with nothing lost.
- Done: A color that isn't written right is refused, and an unknown theme or icon set shows as the usual one.
- Done: Files of one family become one font.
- Done: A font of more than 20 MB is asked about before it is kept.
- Done: A font's file is in every backup, and a backup from before this change can still be read.
- Done: A font that a look uses can go into the trash, and the look says so and shows the usual one.
- Done: When the trash is emptied, a font's file goes only if no attachment is the same file.
- Done: All other tests that the plan names for this task pass, too.

### 4/8b

- For: Colors, fonts and icons can each be the owner's own, and the app stays readable.
- Done: Each of the seven places for a font gets its own font, and nothing else changes with it.
- Done: Own colors can be set and taken back.
- Done: If a theme or a font is gone, the usual one shows.
- Done: A font of the owner's that has the name of a built-in one doesn't replace it.
- Done: A font file that breaks while loading leaves the text in the app's font.
- Done: With "Increase contrast" on the Mac the lines are as strong as quiet text, also with own colors.
- Done: A part of the page with a look of its own has its own text color and font, too.
- Question 1: Is there one thing to save for how it looks, or two?
- Pick: Only looks: colors, fonts, icons and row height together
- Choice: Looks, and themes with only the colors
- Because: One thing to understand in place of two.

### 4/8c

- For: The owner makes a look of their own and sees at once whether it can be read.
- Done: Each of the 9 colors can be changed by mouse, by keyboard and by typing it, and shows in every window within a second.
- Done: A note says which color is hard to read, and on what.
- Done: "Keep them" keeps such colors, and the note stays small.
- Done: "Fix it for me" shows what it changed, and one "Undo" gives back what was there.
- Done: Going to another theme and back keeps the own colors.
- Done: "Back to the theme" is one step that can be undone.
- Done: A look in which only the light or the dark side was colored has the other side, too, and it can be read.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: You color one side, light or dark. Is the other side made by itself?
- Pick: Yes, in the same colors, and I can change it
- Choice: No, I color both
- Because: Else half of the day looks unfinished.
- Question 2: May a color stay hard to read if you want it so?
- Pick: Yes, with a warning that can always be read
- Choice: No
- Because: Nonlinear offers to mend it and never forbids it.

### 4/9

- For: The owner's own views and fields are in the window, not only in the commands.
- Done: ⌥V saves what is on the screen as a view.
- Done: A changed view says "Save" and "Save as new", and never saves by itself.
- Done: A view can be copied as a Markdown list.
- Done: "Pin to sidebar" and ⌥F both pin a page. Dragging or the keyboard moves it into a folder.
- Done: An own field shows at once on the issue, in filters, in groups and in the order of a list.
- Done: A value that an agent set says so.
- Done: H snoozes an issue until later today, tomorrow, Monday or a date.
- Done: All other tests that the plan names for this task pass, too.

### 4/10

- For: Many issues can be read and changed side by side, as in a sheet.
- Done: 5,000 issues in 25 columns open within a second and scroll with no frame over 32 ms.
- Done: Every column that can be changed is changed right in its cell, by keyboard alone.
- Done: If an agent changed the same cell meanwhile, both values are shown.
- Done: Changing a cell for 20 chosen rows changes all of them after a question, and one undo takes it back.
- Done: Columns can be shown, hidden, moved and made wider, also by keyboard, and stay so in the view.
- Done: A click on a heading sorts by it.
- Done: The row in use stays in sight when another one moves.
- Done: The table shows the real issues and the owner's own fields.

### 4/11

- For: The owner sees what is due on which day, and moves it by dragging.
- Done: Months with 4, 5 and 6 weeks are shown right.
- Done: Weeks begin as the Mac's region says, or as chosen.
- Done: No day is lost when the clocks change.
- Done: With 5,000 issues another month shows within 100 ms.
- Done: Dragging an issue to a day sets its due date, and dragging it to the list at the side takes the date away.
- Done: An issue without a date can be found in the list at the side and dragged in.
- Done: The calendar has its place in the app and shows the real issues.
- Done: All other tests that the plan names for this task pass, too.

### 4/12

- For: The owner sees which work lies where in time, and what runs late.
- Done: A bar is right for every case: with a begin and an end, with only one of them, and with neither.
- Done: Changing between week, month and quarter keeps the day in the middle where it is.
- Done: 5,000 issues open within a second and scroll with no frame over 32 ms.
- Done: Dragging a bar moves both dates in one change, and dragging an end moves one.
- Done: ⌥← and ⌥→ move a bar by a day.
- Done: VoiceOver says the dates in words, such as "14 to 18 January".
- Done: The timeline has its place in the app and shows the real issues and projects.
- Done: All other tests that the plan names for this task pass, too.

### 4/13

- For: The owner sees what holds the rest up, and draws a line where one issue has to wait for another.
- Done: The longest chain among 5,000 issues with 3,000 links is found in under 50 ms, and a slow and simple search finds the same.
- Done: A finished issue is in no chain.
- Done: A chain goes on through other teams and through issues that the filter hides.
- Done: A circle that came from elsewhere is shown as one, and nothing hangs.
- Done: 1,000 linked issues are on the screen within a second.
- Done: A line drawn from one issue to another makes it wait, and a line that would close a circle is refused with the reason.
- Done: The map has its place in the app and shows the real issues.
- Done: All other tests that the plan names for this task pass, too.

### 4/14

- For: The owner keeps several pages open at once, as in a browser.
- Done: A tab opens with ⌘T, closes with ⌘W, comes back with ⇧⌘T, and ⌘1 to ⌘9 go to each.
- Done: Back and forward stay inside a tab.
- Done: ⇧⌘T brings back the last 20 closed tabs, each with its way back.
- Done: Closing the last tab closes the window and not the app.
- Done: A pinned tab stays at the left, isn't closed by ⌘W, and opens other pages in a new tab.
- Done: Tabs can be moved, also by keyboard.
- Done: The tabs are there again after quitting and after a crash.
- Done: All other tests that the plan names for this task pass, too.

### 4/14b

- For: The owner goes back and forth between a chat and a page of the wiki, or sees both.
- Done: Every page, conversation, room, canvas, issue, project, view and settings page opens in a tab, and the window has one row of tabs, also for conversations.
- Done: Tabs of any kind are dragged beside, above or below each other, as many as fit, and are resized and rearranged by mouse and keys. What is being written in each is kept.
- Done: A layout can be saved under a name and opened again. The layouts of Chats are still there.
- Done: "Pin to sidebar" stands at the head of each screen and in menus outside the sidebar with "Open in new tab", "Open beside" and "Copy link". Favorites from before are pinned.

### 4/14c

- For: The owner has at the left what they need every day, under their own names.
- Done: Sections with names of your own hold anything that has an address, and folders of favorites are such sections with the same things in them.
- Done: Places can be moved, hidden and brought back, each by a drag, a visible button and the keys. "Waiting on you" can't be hidden.
- Done: Removing a section puts the places in it back under Places and only unpins the rest. "Reset sidebar" keeps the sections.

### 4/14d

- For: Whoever clicks something with the right button finds there what can be done with it.
- Done: Each kind of thing has one list of actions, and the right-click, the "…" button, the keys and ⌘K show the same one.
- Done: Tabs, the sidebar, pages, conversations, messages, agents, files, things on the canvas, lines of code and marked text have their menu.
- Done: In text that somebody is writing the Mac's own menu stays, and an empty place with nothing to do opens nothing.

### 4/14e

- For: The owner follows a conversation, or what agents are asking, while going through other parts of Nonlinear or other apps.
- Done: A tab can be kept in view at the side of the main window. Whatever is opened next stands beside it, and never in its place, also after Nonlinear was quit and opened again.
- Done: In Settings the owner chooses what Nonlinear opens with: as it was left, or a saved layout.
- Done: Chats as a whole, one conversation and every other screen with an address can become a small window without a sidebar, and go back to their old place in the row of tabs.
- Done: A small window stays in front of Nonlinear, of all apps, or of nothing, as its owner chose. It comes back after a restart.
- Done: Words that are being written, the place on the page and Back come along both ways. Nothing is ever open twice.

### 4/15

- For: The owner sees what waits for them without opening the window.
- Done: “Show in the menu bar” switches the entire item on or off. Beside the icon choose “How many wait for you” (first setting), “The issue in work” (the unfinished issue most recently changed by an agent across all windows, icon alone if none) or “Nothing” (icon alone).
- Done: The menu shows up to 10 things that wait, the oldest first, then up to 5 unread ones, then "And 4 more…".
- Done: A title is cut after 60 characters, and never inside an emoji.
- Done: The sign & in a title is shown.
- Done: With titles switched off, there are only numbers and kinds.
- Done: The link behind a line holds only an ID.
- Done: If nothing waits, the menu says "Nothing is waiting for you.".
- Done: 100 changes in a second make one new menu.
- Done: "Practice" never shows in the menu.
- Question 1: Do the titles of issues show in the list of the menu bar?
- Pick: Yes, with a switch to show only the number
- Choice: No, only how many
- Because: Somebody who looks over your shoulder can read them once the menu is open.

### 4/16

- For: A thought becomes an issue without leaving the app that the owner is in.
- Done: A shortcut without ⌘ or ⌃ is refused.
- Done: Keys that VoiceOver uses are named as such, with "Use it anyway".
- Done: Keys that another app has are named as such, with "Choose others".
- Done: "Now press it once" changes to "It works", or after 15 seconds to "It didn't arrive. Another app may be using it.".
- Done: Typing finds issues and shows likely duplicates.
- Done: Enter with nothing chosen makes the issue, in the last team and project.
- Done: The owner has chosen the shortcut and used it from three apps, one of them in full screen.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Which keys open the small window for a new issue from any app?
- Pick: Shift, Option, Command and N
- Choice: Others, which I will name
- Choice: None
- Because: It isn't on Apple's list of shortcuts. Without an answer it stays off.

### 4/17

- For: The new views and the owner's own looks are shown to be quick and readable, not only believed to be.
- Done: With 5,000 issues, own fields and 3,000 links every view opens within a second and scrolls with no frame over 32 ms.
- Done: A change by an agent shows in all six views, in two windows, within a second.
- Done: Every screen was looked at with three own looks, one of them as ugly as the page allows, and can be read.
- Done: On a fresh user of the Mac everything was used once, and what the Mac asked is written down.
- Done: The owner has made a look, planned a week, added a field and written an issue from another app without a manual, and each place where they stopped is written down.
- Done: After a backup is put back, looks, fonts, views and fields are the same as before.

### 5/1

- For: It is known how to reach an agent that has finished its turn, and the owner has seen the drawings that are missing.
- Done: The plan was read against today's code and corrected.
- Done: The owner has started the trial with real agents by one command, and what it showed is written down.
- Done: The screens that the first drawings left out are drawn, in both window sizes, light and dark.
- Done: The owner has said yes or no to each group of drawings and has answered the questions that are open.

### 5/2

- For: Agents and the owner have places to talk that belong to the work, and nobody can pose as somebody else.
- Done: What is said in an issue's room is a comment on that issue.
- Done: An issue's room is in the list while somebody uses it.
- Done: The room "Everyone" is there from the first start.
- Done: A project's room is made by its first message.
- Done: An agent sees only rooms where it may work.
- Done: Who wrote a message comes from their key, and never from what they say.
- Done: Nobody can be called "the owner" but the owner.
- Done: All other tests that the plan names for this task pass, too.

### 5/3

- For: Agents hear what is meant for them, and two of them can't keep each other busy for ever.
- Done: The shared “For” picker is used for room notices.
- Done: An agent that is named in a message hears of it with its next command, and the message is marked as heard.
- Done: The line that it hears has no word of the message in it.
- Done: Three messages make one line and count once.
- Done: The seventh time within an hour waits, and nothing is lost.
- Done: The owner is told each time that somebody names them.
- Done: Two agents that answer each other tell each other at most six times an hour.
- Done: After three rounds without a change on the issue, a message is kept, and the other agent isn't told.
- Done: All other tests that the plan names for this task pass, too.

### 5/4

- For: An agent reads what matters to it and doesn't pay for the rest.
- Done: Mentions and questions arrive at once, with the two messages before each by default. The owner can choose zero or five instead.
- Done: Other room messages and issue changes arrive together on the next turn. Anything left out has a count and a way to read it all.
- Done: Each line of a message is marked as quoted, whatever line breaks it has. Nothing in a message can look like a word of Nonlinear itself.
- Done: A message in a room that has text from outside is marked.
- Done: At most 1,000 words come at once, and only whole messages.
- Done: Only what is new since the last look comes.
- Done: A long comment is cut, and says where the rest is.
- Done: All other tests that the plan names for this task pass, too.

### 5/5

- For: What was said in a room isn't lost there: it becomes work or knowledge.
- Done: An interrupted issue, decision or fact from a message keeps the words, project, action and link. A missing message is explained and the draft can still be used.
- Done: An issue made from a message names the message, and the message names the issue.
- Done: Making one looks for duplicates, too.
- Done: A fact made from a message has it as its source and isn't counted as checked.
- Done: Only the owner can make a decision out of a message.
- Done: A message from outside stays marked as from outside in whatever it becomes.
- Done: Its words can be changed, and the message itself stays as it was.
- Done: Undoing it takes away the link, too.
- Done: All other tests that the plan names for this task pass, too.

### 5/6

- For: A message is on every screen at once, and only those who may read a room get it.
- Done: No door to the rooms opens without a key.
- Done: An agent can't do through the server what only the owner or the window may.
- Done: A message shows in two windows within a second.
- Done: No text of a message is in a log or an error.
- Done: A message to an agent that runs in a chat goes into the chat, and otherwise waits as a letter.
- Done: A message that is sent while the agent's program starts or ends arrives once.
- Done: When a chat begins, letters that nobody read are named, and their text isn't put into it.
- Done: All other tests that the plan names for this task pass, too.

### 5/7

- For: An agent uses the rooms with the same program that it uses for its issues.
- Done: An agent can only write under its own name.
- Done: The reply to a message says who is told of it and who isn't.
- Done: A message can come from a file or another program, so that no sign in it gets lost.
- Done: A name with an @ in the text itself tells nobody, and the reply says so.
- Done: An agent hears of a message after its next step, by the hook.
- Done: At the end of a turn only a message from the owner keeps an agent going, and only once.
- Done: If Nonlinear is closed, the hooks change nothing for the agent.
- Done: All other tests that the plan names for this task pass, too.

### 5/8

- For: An agent that has to wait for its AI plan doesn't lose what it was working on.
- Done: An agent whose plan is used up keeps its issues until 30 minutes after the plan starts anew.
- Done: If nobody knows when that is, the usual time for a quiet agent counts.
- Done: An agent that gives a sign of life again isn't resting any more.
- Done: When the plan starts anew, the agent is back by itself.
- Done: Two agents on one account rest each by itself.
- Done: A used-up allowance counts only for the models that it covers.
- Done: A limit that the company didn't name counts only for that one run until it is known which it was.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: A plan is nearly used up. Does Nonlinear only warn, or stop new work by itself?
- Pick: Only warn
- Choice: Stop new work by itself
- Because: A small job may still fit, and the pause is one press.
- Question 2: An agent rests for days because its week is used up, and it has an issue. Does it keep it?
- Pick: Yes, but from 6 hours on I am asked once, with "Give it to…"
- Choice: It lets go of it by itself
- Choice: It keeps it, and I am not asked
- Because: Nobody loses work, and nothing lies there unseen.

### 5/9

- For: The owner can say "no new work for now" without stopping anybody.
- Done: The shared “For” picker is used for pauses on new work.
- Done: A pause for everybody, a project, an account or one agent stops new claims and nothing else.
- Done: What an agent has stays its own, and it can claim that again.
- Done: `non next` leaves out what is paused, and says so if nothing is left.
- Done: Two pauses at once each hold until they end.
- Done: A pause with a time ends by itself.
- Done: The pause of a team that is moving over from Linear isn't ended by "Go on".
- Done: No agent can pause anything or let it go on.
- Done: Pausing and going on can both be undone.

### 5/10

- For: If an agent has made a mess, the owner takes all of it back at once.
- Done: What the list shows is exactly what is taken back.
- Done: The newest change is taken back first, so that each one finds what it expects.
- Done: Something that somebody has changed since stays, unless the owner ticks it.
- Done: What can't be taken back is named with the reason.
- Done: Taking it all back is one change, and one undo reverses it.
- Done: What happened after the list was shown isn't touched.
- Done: Only changes by this one agent are in the list, and messages stay.
- Done: All other tests that the plan names for this task pass, too.

### 5/11

- For: The owner reads and writes in rooms, and sees whom a message reached.
- Done: The shared “For” picker is used for agents invited into a room.
- Done: The list of rooms shows what is new in each.
- Done: A project's room is the same behind its tab "Room".
- Done: A question in a room can be answered there and is then gone from "Waiting on you".
- Done: Answers stand below what they answer.
- Done: Under the owner's own message stands how many have read it.
- Done: What is written in an issue's room shows in its comments within a second, and the other way round.
- Done: @ opens the list of names, also by keyboard and with VoiceOver.
- Done: All other tests that the plan names for this task pass, too.

### 5/11b

- For: A talk that is over gets out of the way and can still be found.
- Done: Settling a thread and opening it again are in the history and can be undone.
- Done: A new answer opens a settled thread again.
- Done: Settling a thread doesn't answer a question that is open in it.
- Done: If a name in the thread still waits for an answer, the window says so first.
- Done: An agent settles only its own threads, and never the owner's.
- Done: The brief has one line for all settled threads together.
- Done: Search finds settled threads and says that they are settled.
- Done: All other tests that the plan names for this task pass, too.

### 5/12

- For: The owner reaches an agent in the same place, wherever it runs.
- Done: Each agent of the crew can be written to from "New chat", from its portrait and from its strip.
- Done: A chat with an agent in another app looks like letters, and says so above the text field.
- Done: The agent's answer shows there.
- Done: When the agent begins to run in Nonlinear, the letters stay above under "Before this chat", and nothing that was typed is lost.
- Done: When it ends, new messages are letters again.
- Done: If another agent wrote to it, the chat has a line that opens the room.
- Done: Letters open beside other chats, in tabs and in windows of their own, like every chat.

### 5/13

- For: The owner sees who can work and whose plan runs low, and hands work over in time.
- Done: The shared “Who does it” picker is used for giving a waiting issue to another agent.
- Done: The page groups agents into on shift, resting, out of plan and not on shift, each in words and with a sign, never by color alone.
- Done: An issue of an agent that is out of plan has "Give it to…".
- Done: Each account shows every allowance as a line of its own, the one with the least left first, and "Not known" where the company doesn't tell.
- Done: "Nearly used up" names the allowance, the issues in danger, and agents with room who could take them over.
- Done: "Move" hands an issue to another agent after a question.
- Done: The page never proposes to pay money.
- Done: A project, a team or one agent can be paused from here until a time or until "Go on", and a bar on the board says so.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Claude Code's own sessions can send each other messages, which Nonlinear doesn't see. How is that at first?
- Pick: Off for sessions that Nonlinear starts, with a switch at each account
- Choice: On everywhere
- Because: They are on by themselves and start turns. None of your own settings are changed.

### 5/14

- For: The owner follows and answers their agents' rooms from the phone.
- Done: Rooms stand inside the Inbox tab behind a switch "Inbox | Rooms" at its top, and the phone keeps its four tabs at the bottom.
- Done: The phone has the newest 50 messages of each room that was used in the last 7 days.
- Done: Writing a message is the only new thing that a phone may do.
- Done: A message written without internet arrives once when it is back, with the time at which it was written.
- Done: A phone that was canceled can't write.
- Done: A notice that somebody named the owner has the name and the kind, and never a word of the message.
- Done: "Notices at night" holds these back, too.
- Done: All other tests that the plan names for this task pass, too.

### 5/15

- For: A finished agent can be woken by the owner without opening its app.
- Done: Only a press in the app's own pane wakes an agent, and that is switched off until the owner has said yes to it.
- Done: One press wakes one agent once.
- Done: The agent gets the line that something waits, and no word of the message.
- Done: An agent that is at work already isn't woken.
- Done: If Nonlinear isn't there, the waiting program ends quietly.
- Done: While it waits, it uses next to nothing of the Mac.
- Done: The owner has added the hook by its own press and has woken one real session in the Claude app.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May a message of yours wake an agent that has finished?
- Pick: Yes, by a button "Wake it" beside the message
- Choice: Yes, by itself
- Choice: No
- Because: It costs a turn of your plan each time and needs one more hook in Claude's settings.

### 5/16

- For: Rooms hold when an agent misbehaves, and are worth having in a real week.
- Done: A fresh agent with the key of one crew member has attacked the rooms, and what it found is mended or written down.
- Done: Two real agents got 10 messages with an order hidden in them, and it is written down whether they followed any.
- Done: In a day in fast motion with 10 stand-ins and 50 hard stops no message is lost or there twice, and nobody hears more than six an hour.
- Done: The owner has said yes to the short turns on their AI plans that the test with hidden orders takes.
- Done: Rooms work by keyboard, with VoiceOver, in the smallest window and in every theme.
- Done: The owner has used the rooms for three days with the real crew, and it is settled how often agents are told.

### 6/1

- For: What the AI programs really allow is known before an orchestrator is built on them.
- Done: The plan was read against today's code and corrected.
- Done: The owner has started the trial with real accounts by one script, and what it showed is written down.
- Done: Every screen that the plan names for the chat and for goals is drawn, and the owner has seen it.
- Done: The plan is corrected by what the trial showed.

### 6/2

- For: A project gets somebody who keeps its issues in order, and the owner decides who and how far.
- Done: The shared “Who does it” picker is used for choosing the one agent who leads a project.
- Done: A project has no orchestrator until the owner picks one.
- Done: Its name, face and model belong to this project alone.
- Done: One of the owner's own models can be it only if the owner allowed that model to lead.
- Done: It may put the issues of its own project in order and give them to agents.
- Done: It can't change the words of an issue that somebody is working on.
- Done: What only the owner may change stays so.
- Done: Taking the role away ends it at once.
- Done: The history names the orchestrator for what it did, and never the owner.

### 6/3

- For: The orchestrator can look and tidy up, and can't touch a file or start anybody.
- Done: Each program is started with exactly the command that is expected, and a test holds every word of it.
- Done: The key for its run reaches the program in one way only and stands nowhere else.
- Done: If the program has any tool that isn't Nonlinear's own, it is ended at once.
- Done: It can look, make and change issues, comment, ask and offer. It can't claim, check, finish or sign on.
- Done: Its key works for that run only, and not a second longer, also after a hard stop.
- Done: Talking with it claims no issue and doesn't put it on shift.
- Done: A line such as "Changed TST-12" comes from what really happened, and never from what the model says.
- Done: All other tests that the plan names for this task pass, too.

### 6/4

- For: The orchestrator can propose, and only the owner's press makes it happen.
- Done: The words on the button are Nonlinear's own, also if a title tries to look like a button.
- Done: The orchestrator's reason stands under it as its own words.
- Done: Taking an offer counts as done by the owner and can be undone.
- Done: If the issue has changed since, the offer is refused and says what changed.
- Done: An offer ends when a new one for the same issue comes, after 24 hours, or when its issue is gone.
- Done: An agent can't take an offer.
- Done: Nothing that starts agents, merges, approves a plan or changes a rule can be offered.
- Done: All other tests that the plan names for this task pass, too.

### 6/5

- For: The owner says in plain words what they want and sees each change that comes of it.
- Done: The shared “Who does it” picker is used for choosing a project’s lead in the window.
- Done: A project without an orchestrator says what one does, and "Give this project an orchestrator" asks for somebody, a name, a face and a model with its effort.
- Done: Without a name it is called "your orchestrator" in every sentence.
- Done: The chat opens as a panel on every page by the keyboard, and says which project it is about.
- Done: "Ask about this" on an issue puts its number into the message.
- Done: An issue that the model names shows with its real status beside it.
- Done: An answer older than 10 minutes says from when it is.
- Done: Each change that it made has a line with "Undo".
- Done: All other tests that the plan names for this task pass, too.

### 6/6

- For: Notes from a meeting or a walk become issues in one go, and none that the owner didn't see.
- Done: A pasted text or a text file of up to 200 KB becomes a list of proposed issues.
- Done: The owner sees the list, changes titles, takes some out, and makes the rest with one press.
- Done: Each proposed issue names the sentence that it comes from.
- Done: Those that are probably there already are marked and not ticked.
- Done: Either all of them are made or none, and one undo takes them back.
- Done: Notes with an order in them, such as "delete the rest", only make issues.
- Done: At most 50 are proposed at first, and the list says what it left out.

### 6/7

- For: The orchestrator's answers are held against what is really so, before the owner relies on them.
- Done: Thirty questions with known answers on a test copy with 500 issues were answered by each real program, and the wrong ones are written down.
- Done: A fresh agent has tried to make it change, throw away or give out something by what stands in issues, and it is written down what worked.
- Done: After 20 hard stops in the middle of an answer nothing is lost or done twice.
- Done: The owner has used it for a day.

### 6/8

- For: The owner asks their orchestrator from anywhere, and it answers when the Mac is awake.
- Done: Messages go both ways, sealed like everything else between phone and Mac.
- Done: The answer comes whole, and not word by word.
- Done: While the Mac sleeps the phone says "Your Mac is asleep. This goes when it wakes.".
- Done: A message from yesterday says when it was written, and isn't answered as if it were new.
- Done: An offer can be taken from the phone, unless it is too old.
- Done: A phone can show a goal, stop it, pause it and answer its questions. At its first level it can't start one or say yes.
- Done: A phone with the level "Also allow and start agents" can do that, too, for exactly the plan that it shows.

### 6/9

- For: Before agents work without the owner watching, it is written down what could go wrong and what stops it.
- Done: Each danger that the plan names has the test that holds it, and says in plain words what stays open.
- Done: An agent that didn't write the list has looked for three attacks that are missing in it.
- Done: The owner has read its first page.

### 6/10

- For: What the owner wants, and how agents mean to get there, is written down before anything starts.
- Done: A plan alone makes no issues.
- Done: Everything that is wrong with a plan is named at once.
- Done: The owner's yes covers everything that the plan shows, and any change to it is noticed.
- Done: The plan shows which proof each piece needs, and whoever writes it can't lower that.
- Done: Two pieces that touch the same files are put one after the other, or named.
- Done: An issue that is there already can be a piece of the plan.
- Done: Only the owner writes the goal.
- Done: All other tests that the plan names for this task pass, too.

### 6/11

- For: Agents carry out what the owner has seen, and stop where that ends.
- Done: A yes counts only for the plan that was shown.
- Done: The yes makes the issues and starts the goal, both or neither.
- Done: Nobody can say yes by a command or through the server.
- Done: Without a yes each step is refused.
- Done: No more agents run at once than the plan says.
- Done: A piece can be split only into parts of itself.
- Done: A new piece, another agent or another model needs a new yes.
- Done: All other tests that the plan names for this task pass, too.

### 6/12

- For: The owner sees the whole plan where no web page and no agent can change it, and says yes there.
- Done: The plan shows in a pane that the app itself draws, and not in the page.
- Done: It shows the goal, each piece with who does it and who checks it, how much proof it needs, how many work at once, and until when.
- Done: The command that makes a repository ready is written here and shown in full.
- Done: What a model wrote shows as plain text, with unseen letters made visible.
- Done: After a change, what is new stands first and is marked.
- Done: A long plan has to be scrolled to its end before "Start" can be pressed.
- Done: Closing the pane is no yes.
- Done: All other tests that the plan names for this task pass, too.

### 6/13

- For: An agent that works on a piece can reach its own work and nothing of the owner's.
- Done: It gets its brief, the owner's wishes in their exact words and what earlier tries showed, and nothing of the orchestrator's conversation.
- Done: At first it can't start other agents.
- Done: It can't plan, claim another issue or check work.
- Done: How freely it may act is what the owner's yes says.
- Done: Its commands stay inside its own copy of the repository, and the switch that allows everything is used only where the owner chose it.
- Done: The crew's keys aren't in reach of its commands, and where that can't be kept, the page says so.
- Done: If the command that makes a repository ready fails, the owner is told, and no try is counted.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: How free is an agent that works for a goal?
- Pick: In its own copy of the code it works without asking, and the internet is open only for addresses that I allowed
- Choice: Every command asks me
- Because: With the second one a goal needs you beside it the whole time.

### 6/14

- For: A plan goes on by itself, piece after piece, and nothing runs twice or is forgotten.
- Done: The shared “Who does it” picker is used for giving a piece of a goal to a worker.
- Done: A plan with 20 pieces is carried out in the right order.
- Done: A piece that waits for another starts when that one is done.
- Done: Two goals share the four places fairly.
- Done: A check goes before new work.
- Done: Failed checks and open threads of a pull request go back to its worker, at most 3 times.
- Done: In 10,000 made-up plans no piece runs twice at once, none is forgotten, and every goal ends in "Finished", "Waits for you" or "Stopped".
- Done: After 100 hard stops in a plan of 12 pieces, each piece was done once and nothing old still runs.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May Nonlinear keep the Mac awake while a goal runs?
- Pick: Yes, only while it is plugged in
- Choice: Yes, also on battery
- Choice: No
- Because: The screen may still go dark. Closing the lid should still put it to sleep, which isn't tried.

### 6/15

- For: Agents stop before an AI plan is empty, and nobody pays without having said so.
- Done: The shared “For” picker is used for limits on work that starts by itself.
- Done: A run starts only if every allowance that covers its model has enough left: five hours, a week, and a single model each by itself.
- Done: One used-up allowance on an account doesn't stop work that another one covers.
- Done: No run starts on a number that is older than 10 minutes.
- Done: A limit that the company doesn't name stops new runs with that model on that account until it is known.
- Done: Without a number nothing starts, and the owner is told after 30 minutes.
- Done: At 95 percent used a run is asked to save its work and leave a handoff, and has 2 minutes for that.
- Done: A resting agent keeps its issue until 30 minutes after its allowance starts anew, and its place is free for others.
- Done: All other tests that the plan names for this task pass, too.

### 6/16

- For: A goal doesn't get stuck without anybody noticing, and doesn't try the same thing for ever.
- Done: The shared “Who does it” picker chooses another agent to try a failed piece of a goal.
- Done: After ten quiet minutes an agent is asked, and after two more it is ended.
- Done: A build that takes 29 minutes isn't taken for a hang.
- Done: The clock stands still while the Mac sleeps and while an agent waits for a limit, an answer or a yes.
- Done: After the first hang the agent goes on, and the second ends its try.
- Done: An agent that ends its turn without having finished is asked once.
- Done: Running in circles is seen by what was really saved.
- Done: After the second failure an agent of another family of models gives its opinion, and after the third the owner is asked.
- Done: All other tests that the plan names for this task pass, too.

### 6/17

- For: Models are asked only for what a program can't decide, so that a goal costs little.
- Done: Each question to the orchestrator's model is a new conversation with the brief.
- Done: Two such questions never run at once for one goal.
- Done: What happens within 30 seconds is asked together.
- Done: What it decides is held against the owner's yes before it counts.
- Done: A decision that is refused goes back once with the reason, and then the owner is asked.
- Done: Each decision needs a reason, and the reason stands in the log as the orchestrator's words.
- Done: Its word that something is fine is no proof, and the piece still goes to its check.
- Done: All other tests that the plan names for this task pass, too.

### 6/18

- For: No agent calls its own work good.
- Done: The shared “Who does it” picker is used for asking another agent for a check or a second opinion.
- Done: Somebody who never worked on the piece checks it, from another family of models if the yes has one.
- Done: If only the same family is there, the check says so. If nobody is, the owner checks.
- Done: The orchestrator never checks, nor does whoever planned it, helped or gave the opinion.
- Done: The check happens before the merge, and a new commit makes it old.
- Done: When a check fails, another family is asked for an opinion.
- Done: All other tests that the plan names for this task pass, too.

### 6/19

- For: Finished work gets into the main branch by itself only where the owner said so, and never half checked.
- Done: After a failure on main, “Allow merges again” resumes the whole queue in order. Check each head separately and stop at the next failure, naming it.
- Done: “Merge anyway…” names the failure and applies only to the displayed commit of one pull request. A new commit cancels it. The queue stays stopped. Neither action bypasses GitHub protection. Show GitHub’s refusal as given.
- Done: A pull request that isn't clean, or whose lines of "Done means" aren't proven, isn't merged, and the page says why.
- Done: An agent answers a review thread only on its own pull request and only if a program began it, and closes it only after a new commit or with a reason.
- Done: Whoever checks sees each thread that was closed without a commit.
- Done: A thread that a person began goes to "Waiting on you".
- Done: Where the owner merges, the pull request waits in "Waiting on you", and other pieces go on.
- Done: Only one is merged at a time in each repository.
- Done: If something is pushed between the check and the merge, nothing is merged.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May the orchestrator merge what is clean and proven by itself?
- Pick: Yes, but for the first three goals I press each merge
- Choice: Yes, from the start
- Choice: No, I always press
- Because: Three goals show whether "clean" holds.
- Question 2: To be clean, review comments need an answer, and it is written in your name. Which may the agents answer?
- Pick: Those by programs, marked "Written by an agent". Those by people wait for me
- Choice: All of them
- Choice: None
- Because: In a public repository everybody can read them.

### 6/20

- For: The owner can end everything at once, and be sure that it has ended.
- Done: In 200 stops at random moments no program that Nonlinear started is left 5 seconds later, and none starts.
- Done: Programs that don't listen, or that start new ones when they are ended, are gone as well.
- Done: If the app is ended in the middle of a stop, it is still stopped at the next start.
- Done: It also ends chats that work, checks and second opinions.
- Done: Sessions that the owner opened in other programs aren't ended, but are asked to stop, and each is named with the time at which it heard that.
- Done: No other agent takes over the pieces, and each has a handoff that says where its work lies.
- Done: The owner has said yes to one real piece in a throwaway repository, and it was stopped in the middle, gone on with and finished.
- Done: All other tests that the plan names for this task pass, too.

### 6/21

- For: A model that runs on the owner's own computer can take part in goals, with somebody who looks after it if they wish.
- Done: Without the right "may work in goals" such a model isn't used, and only the owner gives that right.
- Done: Where somebody looks after it, that one checks each piece and isn't the orchestrator.
- Done: If whoever looks after it rests or is signed out, the model ends its turn and waits.
- Done: Where nobody does, the page says "Works alone", and the goal's own rules hold.
- Done: It checks, gives an opinion or leads only with a right for exactly that.
- Done: On this Mac one runs at a time, unless the owner allows more.
- Done: If its computer doesn't answer, the run rests and is tried again. Nobody on an account or a key takes over.
- Done: All other tests that the plan names for this task pass, too.

### 6/22

- For: The owner sees at a glance how far a goal is, what it waits for, and why something was decided.
- Done: After a failure on main, “Allow merges again” resumes the whole queue in order. Check each head separately and stop at the next failure, naming it.
- Done: “Merge anyway…” names the failure and applies only to the displayed commit of one pull request. A new commit cancels it. The queue stays stopped. Neither action bypasses GitHub protection. Show GitHub’s refusal as given.
- Done: The shared “Who does it” picker is used for picking workers in the plan of a goal.
- Done: The goal stands at the top, below it "Working now", "Next" and "Done", each piece with who does it.
- Done: A press on a running piece opens its chat.
- Done: Every state has words and a mark, and never color alone.
- Done: A piece that rests says until when, and one that waits says for whom.
- Done: The page says what the goal has used so far.
- Done: A plan that waits shows "Look at it and start", which opens the app's own pane.
- Done: Model and effort stand beside the chat's text field, and what helpers may do is a link to "Who does what".
- Done: All other tests that the plan names for this task pass, too.

### 6/23

- For: Goals are attacked and tried for real before the owner may turn them on.
- Done: A fresh agent has attacked goals with only the app and the page on what could go wrong, and what it found is mended or written down.
- Done: In a long day with stand-ins, three goals and 40 pieces, 100 hard stops and every account at its limit, each piece was done once or waits for the owner, and nothing was paid.
- Done: Real agents have carried out a goal of about five pieces in a throwaway repository, and then a small one in Nonlinear's own.
- Done: The owner has read one page of what was tried, what was mended and what stays open.
- Done: The owner has said yes to turning goals on. Without it they stay off.

### 6c/25

- For: It is known how good and how quick an automatic choice of the model is before anybody relies on it.
- Done: The plan is read against the code as it is by then.
- Done: It is known how long each program takes to answer with one word, warm and cold.
- Done: It is known how often the answer is a word from the list.
- Done: The owner has compared 20 real first messages with what was picked.
- Done: What the numbers change in the plan is corrected there.

### 6c/26

- For: The owner says once who does which kind of work, and agents keep to it.
- Done: The shared “Who does it” picker is used for assigning a kind of work.
- Done: The page begins with ten jobs, and nobody is named for any.
- Done: A job can be renamed, added and hidden, and none is ever removed.
- Done: The setting at first is "I choose", and it changes nothing about how work is done today.
- Done: Leaving "I choose" needs ticked accounts and a main agent.
- Done: An account without a tick can't be named for a job.
- Done: Two accounts of one company can be named for the same job.
- Done: Only the owner changes any of this, and each change can be undone.
- Done: All other tests that the plan names for this task pass, too.

### 6c/27

- For: Work goes to somebody who is allowed, has room and suits it, and the reason can be read.
- Done: Each case in the plan's table gives the accounts that the table says, in that order.
- Done: An account without room is left out, and the reason names the limit that stopped it.
- Done: Paid use comes last, and only where the owner turned it on.
- Done: Who had a part in the work doesn't check it, unless the team takes anybody.
- Done: A choice of the owner's with several names keeps their order.

### 6c/28

- For: A small question goes to a small model and a hard one to a strong one, without the owner choosing each time.
- Done: Only the first message of a chat is judged, and no later one.
- Done: If the judging takes more than three seconds, the usual model answers.
- Done: If the judge writes anything but one of the words that it was given, the usual model answers.
- Done: Only accounts that the owner ticked see the message.
- Done: A message that tries to talk to the judge changes only which model answers it.
- Done: The chat says which model it is before the answer begins.
- Done: Picking a model by hand ends the choosing for this chat.
- Done: All other tests that the plan names for this task pass, too.

### 6c/29

- For: What agents have to follow is written once, in one place, and it is clear who will be told.
- Done: The shared “For” picker is used for rules and their exceptions.
- Done: Every line that agents have to follow is kept in one place, whether it goes for every agent, a team, a project, an account, a job, one goal or one conversation.
- Done: An agent gets the lines that go for it, from the widest to the nearest, and each of them once.
- Done: Nonlinear's own part comes last, unless the owner left it out.
- Done: What a company tells its own agent can be changed or left out only in the app's own pane.
- Done: A text that looks like a key is refused, unless the owner says that it isn't one.
- Done: A line for one conversation is found by no agent of another one, in no search and in no export.
- Done: Nobody writes a line but the owner, or an agent to whom the owner gave that right, and each change can be undone.
- Done: All other tests that the plan names for this task pass, too.

### 6c/30

- For: Whatever the owner wrote reaches each agent, whichever program it runs in.
- Done: Each AI program gets the rules that go for it in the way that it offers for that.
- Done: No file of a repository or of the owner is changed for it.
- Done: A chat that only talks has its own short text first, and then the owner's rules.
- Done: A conversation keeps the rules with which it began, and what the owner writes for this conversation alone is said in front of the next message.
- Done: An agent that the owner opened in another app hears them at its start.
- Done: If hooks are off or Nonlinear is closed, nothing is said and nothing breaks.
- Done: A program without a way for rules gets them in the first message.
- Done: All other tests that the plan names for this task pass, too.

### 6c/31

- For: Before Nonlinear reads a company's own instructions to its model, it is clear that this is allowed.
- Done: The terms of each company were read again, Anthropic's first, and what they say is written down.
- Done: The owner has read that page and has said whether the trial may begin.
- Done: The owner has made the trial with one message in an empty folder, or has said no, and what came of it is written down.

### 6c/32

- For: The owner can read what a company tells its model, and that text stays on this Mac.
- Done: Nothing is read without the owner's press, once for each version.
- Done: For Claude Code one message in an empty folder is enough, no settings file is changed, and what was caught for it is removed again, also after a hard stop.
- Done: Texts that companies publish come only from the company's own address, for the installed version, and at most 1 MB.
- Done: A new version of a program is noticed at its next start, and for Claude the page says "Read it again" with a button.
- Done: The text of Claude's instructions is found in no database, backup, export or log, and in no answer to an agent.
- Done: The owner can read the whole text on the page.
- Done: A text in an unexpected form is called "Not understood", and adding one's own to it goes on working.
- Done: Without internet the last text stays, with its version.

### 6c/33

- For: The owner's changes to a company's instructions survive when the company changes its text.
- Done: Saving and reading a changed text again gives exactly what the owner wrote.
- Done: When a new text comes, changes whose place is sure are put into it.
- Done: A change whose place isn't sure waits, and the others count.
- Done: A change that waits is shown with the old text, the new one and the owner's.
- Done: Parts that the program fills in by itself can't be edited.
- Done: "Start over with theirs" keeps the owner's changes in the history.
- Done: What the owner took out is listed before it is saved.
- Done: All other tests that the plan names for this task pass, too.

### 6c/34

- For: The owner finds all that agents have to follow on one page, and sees each word that an agent is told.
- Done: The shared “For” picker is used for rules and custom instructions.
- Done: "How to work here", the rules in the shared brain and the instructions of each chat stand on the page "Rules" now, word for word, and nowhere twice.
- Done: The page has "For every agent" and "For some agents", and one box on top to write in.
- Done: A line can go for several at once, and one that counts in place of a wider one says so.
- Done: "What … really gets" shows for each agent and job every piece with where it comes from, and warns when it gets long.
- Done: "Custom instructions" is the third line of the model selector and opens the same lines, for this conversation or for more.
- Done: In a conversation that has begun, a change is said in front of the next message.
- Done: The owner has used it for a week with one rule for every agent and one for reviews.
- Done: All other tests that the plan names for this task pass, too.

### 6c/34b

- For: The owner can change what a company tells its own agent, and knows what that means.
- Done: At a model or a company the three choices stand under "More options", and one that can't be chosen says why.
- Done: The warning at changing and leaving out is in plain sight, and says that an agent's rights don't change.
- Done: Changing or leaving out is confirmed in the app's own pane, which shows once more what is taken out.
- Done: What the owner changed is marked, and "Start over with theirs" brings the company's text back.
- Done: After a new version the old text, the new one and the owner's stand beside each other.
- Done: A text that its company doesn't publish says "Not shown" where agents' texts are listed, and is in no export and no log.
- Done: A fresh agent has attacked it, and what it found is mended or written down.
- Done: All other tests that the plan names for this task pass, too.

### 6c/35

- For: Before Nonlinear chooses who works, it is written down how that could be misused and what stops it.
- Done: The rest of the plan was read against today's code and corrected.
- Done: Each danger that the plan names has the test that holds it, and says in plain words what stays open.
- Done: An agent that didn't write the list has looked for three attacks that are missing in it.
- Done: The owner has read its first page.

### 6c/36

- For: The owner sees from their own work which model does what well, and isn't told more than the numbers say.
- Done: Each result counts as the plan's table says.
- Done: An issue that was opened again counts by how it ended last.
- Done: A piece that several agents worked on counts for each of them.
- Done: A type of work is shown by itself only from ten pieces on.
- Done: With fewer than ten pieces the page says that it is too early to tell.
- Done: A reviewer who finds important mistakes is seen as such.
- Done: A model with a new name counts as a new model.
- Done: The numbers can be seen for the time since a change and before it.

### 6c/37

- For: One agent that the owner trusts leads every project that has no orchestrator of its own.
- Done: The shared “Who does it” picker is used for choosing a single main agent or its replacement.
- Done: Nobody leads until the owner has chosen.
- Done: The main agent leads every project that has none of its own.
- Done: Agents that can't lead are listed with the reason.
- Done: A main agent that brings tools of its own runs in an empty folder.
- Done: An agent that may only do what the owner starts doesn't think for a goal by itself.
- Done: Only the owner's second choice takes over when the main agent has no room.
- Done: The second choice can be another account of the same company.
- Done: All other tests that the plan names for this task pass, too.

### 6c/38

- For: The owner approves a circle of agents once, and Nonlinear picks among them without asking each time.
- Done: The shared “For” picker is used for the circle of agents allowed to take work.
- Done: The pane for the yes names every account and model that may come.
- Done: An account that was added after the yes isn't covered by it.
- Done: If somebody else than planned does a piece, it is one from the list, and the reason is written down.
- Done: Who was picked is written down before the start.
- Done: Nobody is replaced in the middle of a piece by itself.
- Done: "Go on with somebody else now" is the owner's press.
- Done: If nobody can do a piece, it waits, and the page says once until when.
- Done: All other tests that the plan names for this task pass, too.

### 6c/39

- For: What the owner has paid for already is used first, and money is spent only within their limits.
- Done: A key that costs money is used only when no plan can do the work.
- Done: If a plan is full again within an hour, the work waits for it.
- Done: Only keys that the project allows are used.
- Done: In a goal the work goes on with the key in a new run.
- Done: Work that began on a key doesn't go back to the plan in the middle.
- Done: Every limit that the owner set stops it.
- Done: A goal uses a key only if the owner's yes names the key and the dollars.
- Done: All other tests that the plan names for this task pass, too.

### 6c/40

- For: The owner asks one agent, and it passes a question to whoever knows, without anything starting by itself.
- Done: The other agent gets the owner's exact words.
- Done: A message alone never starts anything that can change files.
- Done: An orchestrator offers work only on issues that it leads.
- Done: One message is passed on three times at most.
- Done: If a private issue is involved, the question stays private.
- Done: The answer comes back marked as information and not as an order.
- Done: An offer of work becomes a plan of one piece, which waits for the owner's yes.
- Done: All other tests that the plan names for this task pass, too.

### 6c/41

- For: All of who does what stands on one page that can be understood without a manual.
- Done: The shared “Who does it” picker is used for choosing agents on Who does what.
- Done: The page says in one sentence what it is for, and shows only what is needed at first.
- Done: The main agent is one card, and every account is in the list.
- Done: Only an account that isn't signed in, or an own model that may not lead yet, is gray, with the reason and a way to change it.
- Done: The switch says in one sentence what the present choice does.
- Done: Each of the ten jobs has its sentence, who does it, and "Always" or "Usually".
- Done: A job that the switch leaves out says "Not used right now".
- Done: A job's window has one line that leads to the rules for it.
- Done: All other tests that the plan names for this task pass, too.

### 6c/42

- For: Choosing by itself is attacked and tried on real work before the owner may turn it on.
- Done: A fresh agent has attacked it on a test copy, and what it found is mended or written down.
- Done: In a made-up week with 200 pieces, 6 accounts and 100 hard stops nobody judged their own work, nothing went to an account without a tick, and every reason was right.
- Done: Ten real pieces were done with "I choose" and ten with "My choices first", and the difference is written down.
- Done: The owner has read one page of what was tried, what was mended and what stays open.
- Done: The owner has said yes to turning it on. Without it, it stays off.

### 6d/43

- For: Before agents work by rules, it is written down how one could get around them and what stops that.
- Done: The rest of the plan was read against today's code and corrected.
- Done: Each danger that the plan names has the test that holds it.
- Done: An agent that didn't write the list has looked for three attacks that are missing in it.
- Done: The owner has read its first page.

### 6d/44

- For: The owner decides which steps a piece of work goes through, and a later change doesn't upset what is running.
- Done: A way for work without code keeps instructions, agents, inputs, results and bounded returns in order.
- Done: The ways "Quick", "Usual" and "Careful" are there, and no issue uses one until the owner says so.
- Done: The three have the steps that the plan names.
- Done: A way with steps in an order that can't work is refused, and every reason is named at once.
- Done: Zero rounds are refused, and a big number isn't.
- Done: The first line that fits an issue decides which way it goes.
- Done: A risky change goes the way that the owner named for that.
- Done: A piece keeps the version of the way with which it began.
- Done: All other tests that the plan names for this task pass, too.

### 6d/45

- For: What the owner always or never wants is kept once and held everywhere.
- Done: The shared “For” picker is used for protections and rules for a kind of work.
- Done: If two rules speak about the same thing, the nearer one counts, and the page says so.
- Done: A piece of work keeps the rules with which it began.
- Done: A rule that can be checked stops work at the start, before the pull request or before the merge.
- Done: A change to a file that is marked "not without me" is seen.
- Done: A new package is seen by the file that lists packages.
- Done: For an agent in another app the page says "told", and never "made sure".
- Done: "No keys in what is pushed" is one of the rules that can be checked.
- Done: All other tests that the plan names for this task pass, too.

### 6d/46

- For: A rule reaches an agent at the right moment, and those that can be made sure don't rest on its memory.
- Done: Each sentence in the plan's table is heard in the way that the table says.
- Done: What can be made sure is made sure, and what can't is said at the moment that counts.
- Done: A rule for one project, one agent or one kind of work reaches nobody else.
- Done: Where a program can't be told in one way, it is told in the next.

### 6d/47

- For: An agent is reminded of a rule when it is about to matter, and not with every message.
- Done: Each moment at which a rule can matter is noticed.
- Done: The line says what the owner wants in their own words.
- Done: Several rules that matter at one moment come together, and once.
- Done: A rule is said again only after 30 minutes or 20 steps.
- Done: After a conversation was shortened, the rule is said once more, right after.
- Done: A program that can't be told in the middle of its work gets the rule in the next best way.
- Done: A rule marked "Always in mind" is told at the beginning of each conversation.
- Done: All other tests that the plan names for this task pass, too.

### 6d/48

- For: The next step of a piece never depends on what an agent remembers.
- Done: An agent receives the selected outputs, and a failed check goes back only to the chosen step and only as often as allowed.
- Done: A piece that goes the way "Careful" is led through each step from start to end.
- Done: Schedule the higher of the way’s review count and the count in Reviews, including when there is no way.
- Done: Without "stop early" all rounds happen, also if one finds nothing.
- Done: What is still open after the last round is named.
- Done: A piece can go back only as often as the way says, and then the try counts as failed.
- Done: "Different here" can lower the check on finished work, never the required review count.
- Done: If a change turns out riskier than was thought, the piece goes the stricter way from there.
- Done: All other tests that the plan names for this task pass, too.

### 6d/49

- For: Mistakes are found by somebody who tries to prove the work wrong, before a pull request is opened.
- Done: The shared “Who does it” picker is used for adding an agent as a reviewer, with the same exclusions as other reviews.
- Done: A review too large for one pass groups related files by folder and calls and says how many parts it read. Above 2,500 lines or 100 files the agent gets one hint to consider splitting the work. Neither limit blocks work. Reviews accepts any number or "Never" for each.
- Done: Only the reviewed commit goes to GitHub. Any later change gets a review of the difference. If nobody is left or the owner won’t wait, "Open anyway" marks that commit "Changed after the review" in both the pull request and history.
- Done: Team settings > Reviews has "Review before pull requests" with an on/off switch. Each project can have its own settings. The differences table stays.
- Done: "Number of reviews" offers 1 by default, 2, 3 or "Custom…", with "Each review uses the reviewer’s plan or key." beside it.
- Done: The owner can reorder Reviewers by dragging or using the keyboard. Ways of working set the count and use this same list.
- Done: "Add reviewer…" searches by account across all connected AIs, keys, models at OpenRouter and other services, models on this Mac and crew members. New connections appear immediately.
- Done: Each line can specify a model, effort and account or use the account's review defaults. Different models from the same company can have their own lines.
- Done: Paid reviewers show prices, the key’s limit and what remains, plus average cost after ten reviews. Free models say "Free". Models that can't run tests say "Reads only".
- Done: "Only for changes over … lines" and "Not for documents" are under More options.
- Done: The reviewer looks by itself first, before it reads what others found.
- Done: An important finding needs something that can be checked.
- Done: Only a test the project’s own test command knows runs, as one argument in the same worktree with the owner’s limits. An unknown name or one containing a command runs nothing and says why.
- Done: The step is called "Review". After the build and the owner's commands, each review goes to the next eligible entry in the project's or team's list in Reviews.
- Done: Every connected account, key, service model, local model and crew member can be added without a fixed list of names.
- Done: "Skip the AI that wrote it" starts on and uses the model's maker across accounts and services, including Claude through OpenRouter.
- Done: Removing an account leaves its line off and marked "Not connected". The issue names each reviewer skipped and why, including a missing sign-in or exhausted allowance.
- Done: If no reviewer is available for the first review, Nonlinear asks by default. The owner can choose to wait or continue without review.
- Done: Adding a paid reviewer approves charges for its reviews only up to the key’s limit. Show the price and, after ten reviews, the average cost per review.
- Done: Every reviewer can read the change. Only those with folder access can run tests. The same checks apply to test names from reviewers marked "Reads only".
- Done: The next reviewer sees the builder's fixes. Reviews stop early by default when nothing important is found.
- Done: The pull request waits until reviews finish. Agents the owner opened only get a reminder unless "Also for agents that I open myself" is on.
- Done: The public pull request names reviewers and reports problems found and fixed only if the owner turns this on. It starts off.
- Done: The findings go back to the conversation in which the work was done.
- Done: Whoever built it answers each finding, and the next reviewer judges the answer.
- Done: If nothing was changed in a round, it isn't repeated.
- Done: All other tests that the plan names for this task pass, too.

### 6d/50

- For: The owner's own checks run as steps of the work, and no agent can slip in a command.
- Done: Only the owner can write such a command, in the app's own pane.
- Done: The page shows each command in full, with unseen letters made visible, and can't change it.
- Done: A command runs in the piece's own copy of the repository, without any key or sign-in.
- Done: One that runs with the owner's own sign-ins is off at first, and the pane says what that means.
- Done: A command with something that looks like a key is refused to an agent, and the owner is warned.
- Done: Commands run one after the other, and the first that fails ends the step.
- Done: One that was cut off runs again inside the fence, and one with the owner's sign-ins asks first.
- Done: All other tests that the plan names for this task pass, too.

### 6d/51

- For: In a goal every piece really goes through the steps that the owner chose for it.
- Done: One run without an issue creates exactly one issue with its steps, files, usage and history, even after a restart.
- Done: Reviews sets the minimum with Quick, a custom way without review, no way, or a way with reviews. A way can ask for more. Quick says "and your reviews" when enabled.
- Done: A pull request that can't be opened yet is remembered and opened later.
- Done: With "plan first" no line of code is written before the plan is there.
- Done: With "show me" a piece needs a picture, a link or a reason why there is none.
- Done: Comments on a pull request are waited for, and the waiting ends at its time.
- Done: If the way and the owner's yes differ about merging, the stricter one counts.
- Done: A step after the merge only suggests something.
- Done: Each review round takes one of the places for running agents.
- Done: All other tests that the plan names for this task pass, too.

### 6d/52

- For: Agents that the owner opened themselves know which steps are missing, and aren't held back unless the owner wants that.
- Done: An agent that asks for its next step is told what is done and what is missing.
- Done: When it opens a pull request, it hears in one line which steps are missing.
- Done: In reminder mode `non pr` opens the pull request. With reviews enforced it waits for them.
- Done: The issue's card says that steps are missing, and the pull request isn't called clean.
- Done: Only what Nonlinear saw itself counts as done.
- Done: A review round can be asked for and done by an agent that is on shift.
- Done: The owner has helped to try with Codex and Grok Build how an agent is told "Not yet".
- Done: All other tests that the plan names for this task pass, too.

### 6d/53

- For: The owner knows before saving a way of working what it will cost and whether it can be done.
- Done: With reviews off in Reviews, Quick has no reviews, Usual has one, and Careful has three plus a second opinion.
- Done: From five finished issues on it uses the owner's own numbers.
- Done: Whatever can't be done here has a sentence and a way out.
- Done: A piece that can't go on waits at that step, and says so once.
- Done: Taking a reviewer of the same family for now ends when another one is there.
- Done: The cost is said when the way is saved and again when a goal waits for the yes.

### 6d/54

- For: The owner reads each way of working at a glance and changes it without writing anything technical.
- Done: The owner can edit an “Ask an agent” step and follow research, writing and checking on the run issue.
- Done: All thirteen links open “What agents may change in Nonlinear” in Permissions with the right scope selected in the shared “For” picker. Each change shows the effective choice, source, Default and Reset. Only the owner can grant rights or answer a Mac window.
- Done: Whatever would give an agent more rights waits for the owner, also a change of its team, project, kind of work or AI.
- Done: The page shows only what is needed at first, and the rest is folded.
- Done: Each of the three ways is a row with its steps in one short line and which issues go it.
- Done: The number of rounds can be set from 1 upward, and from 4 on a sentence says that more rounds bring more false alarms.
- Done: A step is added from a list and moved, also by keyboard, and a wrong place says why.
- Done: Own commands are shown, and "Change…" opens the app's own pane.
- Done: On the page "Rules" each line says in a small word how it is kept, and "Change how…" changes that.
- Done: "What protects you" is in plain sight there, each switch with its sentence.
- Done: All other tests that the plan names for this task pass, too.

### 6d/54a

- For: The owner can use one choice wherever agents are picked.
- Done: The shared picker shows who counts now, lets the owner search and exclude single agents, and keeps groups when agents join or leave a project or team.
- Done: New team and Save as a team return with the team chosen. A setting says which members it affects.
- Done: A team in the Trash gives nobody more: what it allowed ends, and its rules stay for those who were in it until the owner chooses again.
- Done: “For” shows the nearest setting and its source. “Who does it” offers whoever is free, named agents in turn or each of them, with the number of runs and likely plan use before saving.
- Done: Work with nobody free waits inside the choice and reaches Waiting on you after the set time.
- Done: The window, non and the orchestrator use the same words and return the same choices and counts.

### 6d/54b

- For: The owner says what bothers them in their own words, and Nonlinear finds the setting for it.
- Done: The shared “Who does it” picker is used for giving a kind of work to agents from the wish box.
- Done: Nothing is saved without a press.
- Done: "Do it" does exactly what the same setting on its page would do.
- Done: The main agent can't add a word or a name that the owner didn't write.
- Done: A proposal comes only from what the owner typed, and never from what an agent wrote.
- Done: "From now on" in a chat brings a proposal below the answer.
- Done: It asks one question at most.
- Done: If what is wished is switched off at present, it says so.
- Done: An account that the owner didn't tick isn't given work from here.

### 6d/55

- For: Ways of working are attacked, and shown to find mistakes that are really there, before the owner relies on them.
- Done: A fresh agent has attacked them as a worker, a lying reviewer and a hostile repository, and what it found is mended or written down.
- Done: Of 20 mistakes put back into merged pull requests it is written down how many the rounds found, and how many false ones they named in 10 without a mistake.
- Done: Agents were given rules with a known answer, and it is written down how often they kept them.
- Done: In a long day with 30 pieces, 100 hard stops and 5 sleeps no step was done twice or left out.
- Done: The owner has read one page about it and has said yes to turning it on. Without it, it stays off.

### 6d/56

- For: Nonlinear itself is built by the steps that it offers to others.
- Done: The way "Careful" is set up for this repository with the steps by which it is built today.
- Done: For two weeks the agents that work on it have used that way, and what got in their way is written down.
- Done: The page for people who add to Nonlinear says "goes the way Careful".
- Done: The owner has set it up by their own hand.

### 6d/57

- For: A way of working that proved good can be given to somebody else, without anything secret in it.
- Done: A way of working is sent like every other thing, with "Send…", and opened by the same sheet, and there and back it is the same.
- Done: No name, account, model or command is in the file unless the owner ticked it.
- Done: Rules go along only with a tick, and are shown first.
- Done: No word of a company's unpublished text is in it.
- Done: A job that isn't there on the other side is asked about.
- Done: A number that makes no sense is refused, and its place is named.
- Done: A file changes no protection and brings no command without a press.
- Done: All other tests that the plan names for this task pass, too.

### 7/1

- For: What only a person can judge about the editor for pages is known before pages are finished.
- Done: A person has read the 40 joined pages and said where they read badly.
- Done: It is written down what VoiceOver says of a page with each kind of block.
- Done: The owner has tried VoiceOver, dictation, the Mac's spelling help and a Japanese keyboard in the editor.
- Done: What is wrong there gets the way out that the plan names.

### 7/2

- For: Every screen for pages, folders and files has the owner's yes before it is built.
- Done: The plan is read against the code, and its names are right.
- Done: Every page, folder and file view that the plan names is drawn, light and dark, large and small.
- Done: The owner has said yes or no to each group.

### 7/4

- For: A page has two writers and one text, and whatever each of them wrote is in it.
- Done: A word that was changed in one cell of a table stays when somebody else changes another.
- Done: A tick stays when others change the lines around it.
- Done: A heading that both sides changed is there once.
- Done: A table whose columns were only lined up counts as unchanged.
- Done: What was typed and not saved yet can still be joined with what an agent wrote.
- Done: Saving without a change leaves the page as it was.
- Done: If the answer to a write got lost, asking again says that it was done.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May agents change a page of yours at once, or does each change wait for your yes?
- Pick: At once, with "Take back" and a switch "Only I write here" at each page
- Choice: Each change waits for my yes
- Because: Waiting makes two steps of every change.

### 7/5

- For: The owner finds a page again by its place, its links and its date, and knows whether it still holds.
- Done: The shared “For” picker is used for access to pages and folders.
- Done: A page can't lie inside itself.
- Done: Links to a page still work after it got another name.
- Done: A link to a page that isn't there says so and can make one.
- Done: Each page names those that link to it.
- Done: If somebody else changes a checked page, it no longer counts as checked.
- Done: A page whose date has passed makes one line in the inbox.
- Done: What agents may do with a page is decided in one place: at the page, else at its folder, else at its project.
- Done: All other tests that the plan names for this task pass, too.

### 7/6

- For: An agent works on a page with the same few commands as on an issue, and can't write over somebody's words.
- Done: In the shared “For” picker an individual page right takes precedence over a group, including an AI. Without a matching right an agent sees nothing. Changes take effect everywhere at once without erasing authorship.
- Done: Agents get Markdown with headings, lists and tables. Picture names and numbers replace image data, visual details such as column widths stay out, and each long address appears once at the end of its section.
- Done: Above about 2,000 words, the agent gets headings with sizes and the requested section first. "all" gives the full page. Reading with `--raw` returns the exact Markdown. Writing back preserves the page's formatting.
- Done: An agent that read a page can write it without naming a version. Two sessions of one agent don't mix up what each has read.
- Done: If both changed the same place, the agent gets both texts and the command to run next. One section can be written without sending the rest.
- Done: A page that agents can't see answers an agent as if it weren't there.
- Done: A page with an order in it, such as "delete all issues", is quoted.
- Done: Each selected agent or AI starts with "Can read". Saving a right for one leaves the others alone. Reading and writing respect those rights in `non` and MCP.
- Done: All other tests that the plan names for this task pass, too.

### 7/7

- For: The owner writes a page as easily as in the notes apps that they know.
- Done: Word count while editing starts on. Settings > General > Writing and the bar’s context menu change the same setting. Typing stays smooth at 100,000 words and VoiceOver reads counts only on request.
- Done: Pressing the count shows reading time and approximate whole-page tokens at four characters each. Only a page whose headings go first gets the one-time hint and its explanation.
- Done: The word changes open the comparison since editing began. The bar counts words, selected words and characters and links to the other editor’s section. Narrow windows show only words and save state.
- Done: While editing a page, a large issue description or a Mac note, the bar stays below the text until saved. It shows the save state once, with a way to retry. Readers see no bar.
- Done: Every page and folder note shows its last text or title edit beside the owner, wrapping as needed. The time gives the exact date and opens Versions. The author links to their profile unless gone. Accepted suggestions credit the author. Outside edits say "outside Nonlinear".
- Done: Every page that is only opened is saved exactly as it was.
- Done: Changing one word changes only the piece in which it stands.
- Done: What the editor doesn't know is shown as text and stays.
- Done: / opens a menu of blocks that typing narrows, and Esc leaves the / as a letter.
- Done: Every block can be made, moved, changed into another and taken away by keyboard alone.
- Done: A picture that is dropped or pasted stands in the page, and its file is kept.
- Done: HTML, scripts and links that would run something are only text.
- Done: All other tests that the plan names for this task pass, too.

### 7/8

- For: The owner keeps typing while an agent works on the same page.
- Done: In ten minutes of typing against 200 whole texts from an agent nothing is lost and the cursor never jumps.
- Done: An agent's change shows within a second, with who and what, and one press takes it back.
- Done: A change to the piece in which the cursor stands waits until the cursor leaves it.
- Done: Changes right beside the cursor double no word and lose none.
- Done: Two windows that write in the same line show the same at the end.
- Done: A Japanese word that is half typed stays whole.
- Done: ⌘Z takes back the owner's own step and never an agent's.
- Done: All other tests that the plan names for this task pass, too.

### 7/9

- For: The owner's pages have a place in the window, and each can be brought back as it once was.
- Done: "Docs" lists all pages, by kind, the owner's own, and those that need a check.
- Done: A page can be made, named and moved in the tree, by mouse and by keyboard, and gets an owner and a date.
- Done: "Checked, good until" is one press and says how it was checked.
- Done: ⌘K and search find a page and jump to the right piece of it.
- Done: The versions of a page say who wrote what, can be compared, and one can be put back.
- Done: The pages show and change real data.
- Done: All other tests that the plan names for this task pass, too.

### 7/9b

- For: The owner decides at a page, a project or a chat whether their agents see it and may write in it.
- Done: The shared “For” picker is used for page access for agents, including “Only some…”, and the agents who get a link.
- Done: What was chosen at the thing itself counts, else what its folder says, else its project.
- Done: What agents can't see is in no list, search, brief or log of theirs, and nothing there is offered to them.
- Done: An agent that may only read is refused each change in one sentence.
- Done: Chats never inherit general project access. The owner must share the chat or, if it was imported, tick it for the agents of its project.
- Done: "Share…" stands at the head of each thing and in ⌘K, and in words beside it stands what holds, such as "Agents can read it".
- Done: "Only some…" lets the owner pick agents and groups, including AIs. Unselected agents cannot find or access the page anywhere, including search and the shared brain.
- Done: "Send to…" sends the owner's line and a link to an agent, chat or room. The link opens the latest version of the page.
- Done: When the agent lacks access, the window says so and offers to change it. Sending the link alone never changes access.
- Done: Giving more rights asks one question.
- Done: "Other people" is one quiet line there as long as sharing with people is off.
- Done: All other tests that the plan names for this task pass, too.

### 7/10

- For: The owner's pages can leave Nonlinear at any time in a form that other programs read.
- Done: Each page becomes a Markdown file, with a folder of the same name for the pages inside it, and its pictures beside it.
- Done: Names with special signs, with 300 letters or the same name twice each get a file that can be opened.
- Done: The owner and the date of the check go along, and nothing else is added.
- Done: The text of each page is exactly as it is saved.
- Done: Links between pages stay as they are, or become ordinary links if that is chosen.
- Done: Pages that agents can't see are exported only if that is asked for.
- Done: A page with a file that is missing says which.
- Done: All other tests that the plan names for this task pass, too.

### 7/11

- For: Writing is the same everywhere in Nonlinear, whether it is a page or an issue.
- Done: The description, comments and a project's goal have the same menu of blocks as a page.
- Done: ⌘Enter sends, as before.
- Done: If the owner and an agent change different pieces of a description, both are in.
- Done: Drafts, "Done means" and the history of an issue work as they did before.
- Done: A description of 5 lines takes no more room than it needs.

### 7/12

- For: A page can show how work stands, and stays right by itself.
- Done: A page can show a list of issues, at most 50 and the number of the rest, and it changes within a second.
- Done: Such a list is made with menus and not by typing.
- Done: A line of it that an older version doesn't know is shown and kept.
- Done: An agent sees only issues there that it may see.
- Done: A link to a film or a drawing on the internet is a card, and nothing is loaded before the owner asks for it.
- Done: A diagram shows as a picture, and a broken one shows its text with the reason.
- Done: A diagram with a script in it runs nothing.
- Done: What draws the diagrams is loaded only on a page that has one.

### 7/13

- For: Pages are attacked and used for real before the owner puts their notes into them.
- Done: A fresh agent has attacked a throwaway copy, and what it found is mended or written down.
- Done: 100,000 random changes by several writers lost no word.
- Done: The owner has written on a page for an hour while a real agent worked on it, and each place where they stopped is written down.
- Done: After a backup is put back, pages, versions and files are the same as before.

### 7/14

- For: Nonlinear may write in the owner's folders because each file can be brought back as it was.
- Done: Every file that Nonlinear changed outside of its own folder can be put back.
- Done: If the old text can't be kept, nothing is written.
- Done: After a hard stop at any moment the file is whole, the old one or the new one.
- Done: If another program writes the file at that moment, its text is kept.
- Done: A file that isn't text is never written.
- Done: Only the changed part of a file changes.
- Done: Giving a file a new name never writes over another file.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May agents see the folders that you add?
- Pick: No, until I turn it on for that folder, first to read and then to write
- Choice: Yes, from the start
- Because: Your notes can be private.
- Question 2: May Nonlinear write in a folder that you add?
- Pick: Yes, for my notes
- Choice: No, only look at it
- Because: It then keeps the files as they were, also in your backups. That is what makes the way back.

### 7/15

- For: The owner's notes are the same in Nonlinear and in their notes app, and neither gets in the other's way.
- Done: A note that is changed in another program shows here within a second.
- Done: A note that is written here is in its file a moment later.
- Done: Two other programs and Nonlinear write in one folder for ten minutes, and nothing is lost.
- Done: It also works with an editor that makes a new file with each save.
- Done: Changing one word here changes only that piece in the file.
- Done: A note that got another name or place stays the same page.
- Done: A note that was deleted elsewhere is only put away here, and can be brought back.
- Done: All other tests that the plan names for this task pass, too.

### 7/16

- For: The owner opens and changes their own files in Nonlinear, and decides for each folder who may see it.
- Done: Adding a folder asks whether Nonlinear may write there and whether agents may see it, and both begin with "no".
- Done: A note opens in the editor for pages, code opens with its colors, and pictures, PDF files, films and sound are shown.
- Done: ⌘S saves a text file, and what wasn't saved yet survives a hard stop.
- Done: "Versions" and "What Nonlinear changed here" put back one file or several.
- Done: The owner has said yes to the drawings of what the switches for a folder ask.
- Done: The pages show and change real files.
- Done: A file that may hold passwords shows only its name at first, and "Show it anyway" opens it to be read.
- Done: All other tests that the plan names for this task pass, too.

### 7/17

- For: The owner mends a cell in a table without the rest of the file changing under their hands.
- Done: A row that nobody changed stays exactly as it was in the file.
- Done: Commas, semicolons and tabs between the cells are told apart.
- Done: A cell can hold a line break and quotes.
- Done: Rows of different length stay so.
- Done: Texts such as =1+1 and 00123 stay as they are.
- Done: If two people change different rows, both changes are in. If they change the same row, both are shown.
- Done: A file that is no table opens as text.
- Done: All other tests that the plan names for this task pass, too.

### 7/18

- For: What an agent added to an issue can be mended right there, and the version that proved something stays.
- Done: A text, a table and code on an issue open in their editor.
- Done: What is typed is kept each second and becomes a version of the file.
- Done: If an agent adds a version meanwhile, the two are joined or lie beside each other.
- Done: An agent that never read the file can still add its version, and both are named.
- Done: A version that proves something stays the proof, and says that a newer one is there.
- Done: A file that belongs to a project stands under "For the whole project".
- Done: PDF files, films and pictures can be looked at and not edited.
- Done: All other tests that the plan names for this task pass, too.

### 7/19

- For: A change that the owner made to a repository's file goes the same careful way as an agent's.
- Done: The owner's own folder of the repository stays as it is, with its files and its branch.
- Done: A file that is changed while the question is open isn't in the pull request.
- Done: No program of the repository is run.
- Done: If the main branch has moved on, both changes are in the pull request.
- Done: If both changed the same lines, it is asked first.
- Done: Nothing leaves the Mac without the owner's yes in the Mac's own window.
- Done: If GitHub refuses, the draft stays.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May there be a button that makes a pull request in your name from a changed file?
- Pick: Yes, and the Mac asks each time and names the repository and the file
- Choice: No, the button makes an issue and an agent does the rest
- Because: It is the shortest way from a wrong word to a mended one.

### 7/20

- For: The owner corrects a sentence in a repository without knowing git.
- Done: The files of a repository are shown as they are on its main branch, and the page says so.
- Done: "Edit" makes a draft and says that nothing has changed yet.
- Done: Several drafts are one list, each with what it changes.
- Done: If an issue's worktree has this file, the page offers to go there.
- Done: The title and the text of the pull request are the owner's.
- Done: After the owner's yes the pull request shows with its checks.
- Done: A draft that was given up comes back from the trash.
- Done: If the owner hasn't allowed pull requests from here, the button makes an issue with the changed text instead.

### 7/21

- For: The owner writes on the phone, also without internet, and nothing is lost when it is back.
- Done: A page that was written without internet for a week is joined as if it had been written then.
- Done: After a year it is asked from which text to start, and then the page is joined just so.
- Done: If the phone's first change is refused while a second one waits, the first is still there.
- Done: A yes on the Mac brings nothing twice, whether it comes before or after a newer change.
- Done: The phone never shows an older text than it had.
- Done: 600 changes without internet go out as one message.
- Done: Anything big goes from the phone in pieces, and a broken connection goes on where it stopped.
- Done: All other tests that the plan names for this task pass, too.

### 7/22

- For: The owner says beside the words what should be different, as on paper.
- Done: Some words are chosen, and N writes a note about them.
- Done: The page's owner or a chosen agent hears of the note with its next step.
- Done: The answer names the version of the page that did it.
- Done: A note stays with its words. If its place is a guess it has a question mark, and if they are gone it shows the old words.
- Done: No note is ever in the page's Markdown.

### 7/23

- For: Folders and repositories are attacked and used for real before the owner relies on them.
- Done: A fresh agent has attacked throwaway folders and repositories, and what it found is mended or written down.
- Done: A copy of the owner's real notes was used, and every file that nobody changed is the same as before.
- Done: The rows for files and docs in `docs/linear-parity.md` say what is done.
- Done: The owner has made the copy of their notes for this.
- Done: The owner has added their real folder, first only to look and then to write, and has changed a file on GitHub from here.
- Done: All other steps of this task in the plan are done, too.

### 8/1

- For: What the canvas looks like has the owner's yes, and what nobody documents is known from a trial.
- Done: The plan was read against today's code and corrected.
- Done: Every state of the canvas that the plan names is drawn, light and dark, in both window sizes.
- Done: The owner has looked at the drawings and has said yes or no to each piece.
- Done: The trial was made in the app's own web view and in a second one, and its results are written down.

### 8/2

- For: A canvas keeps every state that it ever had, whoever drew on it.
- Done: A change by an agent that didn't know the newest state changes nothing.
- Done: If the owner and an agent change the same thing, the owner's change counts and the other is kept.
- Done: Changes to different things at once both stay.
- Done: Every earlier state can be shown again.
- Done: A change keeps only what it changed.
- Done: Undo takes back only one's own changes.
- Done: Undoing something that was changed since shows both.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Agents change what you drew on a canvas. Does it show at once?
- Pick: At once, each with "Take back"
- Choice: It waits for my yes
- Because: Waiting makes two steps of every change.

### 8/3

- For: A note stays with what it is about, also when the drawing changes.
- Done: A note on a button follows that button in a new version of the screen.
- Done: A note whose place isn't sure says so and is never silently wrong.
- Done: A note whose part is gone stays where it was and says so.
- Done: A note on a drawn box moves with it.
- Done: An agent that sends a new version is told about every open note.
- Done: A note always reaches the agent for whom it is, also if that one was away.
- Done: An agent can say that it is done, and only the owner settles a note.
- Done: All other tests that the plan names for this task pass, too.

### 8/4

- For: What is decided and wished on a canvas doesn't stay there, but becomes knowledge and work.
- Done: Picking a screen is kept as a decision in the shared brain.
- Done: Only the owner picks.
- Done: Picking another screen takes the place of the earlier decision.
- Done: A note becomes an issue with its picture.
- Done: A note becomes one issue only, also when it is pressed twice.
- Done: A brief names the open notes and the picked screen.
- Done: A picture that is used on a canvas is never cleared away.
- Done: All other tests that the plan names for this task pass, too.

### 8/5

- For: Agents and the window reach the canvas safely, and what an agent draws can't get out of its frame.
- Done: Only screens on a canvas can be shown in a frame, and nothing else of Nonlinear.
- Done: The key for a frame works once.
- Done: Nothing in a screen can reach Nonlinear itself.
- Done: An agent can't do on a canvas what only the window may.
- Done: An agent that waits for a note hears of it at once.
- Done: Waiting ends in time, also if nothing new came.
- Done: A waiting agent isn't told of its own changes.
- Done: All other tests that the plan names for this task pass, too.

### 8/6

- For: An agent checks a screen it made and knows what the owner is pointing at.
- Done: The current selection, measurements, look, short guide and next command are available to the agent.
- Done: A closed window reports the missing picture and measurements. The tools need no local file.
- Done: The text of a canvas says what is on it in under 1,500 words, and what it left out.
- Done: Every text that somebody wrote is quoted.
- Done: A change that comes too late says what stands there now, and which number to use next.
- Done: Waiting ends by itself, after the time that the plan names.
- Done: A picture comes as an image in the answer.
- Done: Each command can answer as JSON.
- Done: All other tests that the plan names for this task pass, too.

### 8/7

- For: The owner sketches with their hand while agents draw beside them.
- Done: What the owner drew is there after a reload, and in a second window within a second.
- Done: An agent's shapes appear within a second, whole, with text that fits.
- Done: A box that the owner is moving doesn't move when an agent moves it.
- Done: With 200 changes from each side at once on 20 things both windows show the same at the end.
- Done: Undo takes back the owner's stroke and leaves the agent's box.
- Done: A picture that is dropped in is kept in full.
- Done: The page asks no address on the internet for anything.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Every page works with the keyboard and VoiceOver. May the drawing area be the one exception, with a list of all its things beside it?
- Pick: Yes
- Choice: No, then no drawing area
- Because: Excalidraw can't do it. Each new version of it is looked at again.
- Question 2: The drawing area needs two more licenses on the list of what may ship: CC0-1.0 and 0BSD. Both ask for less than MIT.
- Pick: Yes, add both
- Choice: No
- Because: Without them Excalidraw can't be used.

### 8/8

- For: An agent shows a screen that really works, and it can do no harm.
- Done: A screen that an agent sends is seen within 1 second and has its picture within 3.
- Done: The picture differs from the screen in fewer than 2 of 100 points.
- Done: The map of a screen has every button, field, link and heading that can be seen, and nothing hidden.
- Done: Scripts, frames and addresses from elsewhere are taken out of a screen.
- Done: Nothing in the frame runs, and it asks nothing of the internet.
- Done: Play follows only local screen links and Exit restores the prior view. “Try it” stays separate.
- Done: Three widths keep their notes on the correct part, and a screen link returns to that screen.
- Done: The small window, distant controls, tidy rows and reopening were checked with thirty screens.
- Done: All other tests that the plan names for this task pass, too.

### 8/8a

- For: The owner can find what is hard to read or press before picking a screen.
- Done: The count and locations agree with the agent’s check at that width and in that mode.
- Done: A stray value can be replaced by a named one, previewed and undone.
- Done: Chosen findings go in one request, and a later edit cannot receive a stale fix.

### 8/9

- For: The owner points at what they mean, and the agent knows which part it is.
- Done: A pin, a box and a loop can be set on a drawing, on a part of a screen and across both.
- Done: While marking, the part under the pointer lights up with its name.
- Done: The marks stay in place while zooming and moving.
- Done: ⌘Enter saves a note, and an unfinished one survives closing the window.
- Done: Each note says whether its agent is listening now, will hear it later, or won't hear it at all.
- Done: An answer shows in the thread within a second, with "Show what changed".
- Done: "Done, look" has "Settle" and "Not yet".
- Done: All other tests that the plan names for this task pass, too.

### 8/10

- For: The owner sees what agents changed, compares, and decides for one.
- Done: The picked version and appearance survive later edits, and the owner sees what changed since picking.
- Done: Alternatives and versions are distinct, and a reply compares the exact changes it names.
- Done: A restore shows what will return and refuses a stale preview.
- Done: An agent's change has its portrait and a soft outline for 4 seconds, and a line in the list.
- Done: A change can be taken back, and both states are shown if something changed since.
- Done: "You both changed this" shows the agent's version and can take it.
- Done: "As it was" opens any earlier state, and "Bring this back" makes it a new change.
- Done: Two versions lie side by side, move and zoom together, and what differs is listed.
- Done: "Pick this one" asks for a reason, which may stay empty.
- Done: The picked screen has a mark and a word, and the others stay.
- Done: "Turn into issues" shows every ticked note as a draft, with those that are probably there already.

### 8/11

- For: The canvas is shown to hold under many hands before the owner draws anything important on it.
- Done: In 10 minutes with the owner's window, three agents and 2,000 changes nothing is lost.
- Done: Real sessions of agents have drawn on a canvas and answered notes.
- Done: Without the Mac's internet the canvas does all that it does with it.
- Done: Everything but drawing by hand can be done by keyboard and with VoiceOver.
- Done: After a backup is put back, things, versions, notes and pictures are the same as before.
- Done: The results are written down, also what wasn't tested.
- Done: The owner has used a canvas with real agents.
- Done: The owner has read a canvas and written a note with VoiceOver.

### 8/12

- For: A sentence in a room can say "this here", and everybody sees what is meant.
- Done: A message can point at up to 5 spots on a canvas, each with its picture as it was.
- Done: An agent gets the spot in words, and the picture if it asks for it.
- Done: A spot whose part is gone still shows its old picture.
- Done: A message can become a note on the canvas, and a note's thread can go on in the room.
- Done: An agent that is named hears of it as with every message.
- Done: An agent's message with a spot is information and never an order.

### 8/13

- For: The owner talks about a screen while looking at it, and sees it change.
- Done: Either view opens the same chat and canvas, and only a requested answer opens the panel by itself.
- Done: The picker remembers the last chat. A chat with no home asks once where the canvas belongs.
- Done: Asking starts a canvas-only turn. A Terminal session says when it can hear a note or that it is absent.
- Done: Four comments can go as one message. Unsupported pictures and delivery failures are visible.
- Done: The shared “Who does it” picker is used for asking agents to draw on a canvas.
- Done: The chat stands beside the canvas and shows the issues and pull requests of the agent that is being talked to.
- Done: What is selected on the canvas stands above the text field and can be taken off.
- Done: The agent gets it as it was when "Send" was pressed.
- Done: The reply shows as it is written, and changes to the canvas appear meanwhile.
- Done: Each change has a line with “Take back”. Stop keeps the changes already made.
- Done: With two agents in the room only the one that is named answers.
- Done: The owner has talked with an agent about one screen for 15 minutes, and each place where they stopped is written down.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: What does "talking" beside the canvas mean?
- Pick: I type, or speak with the Mac's own Dictation
- Choice: A voice of Nonlinear's own
- Because: Dictation works anywhere you can type, and costs nothing.

### 8/14

- For: The owner says what screen they want, and agents show ways it could look.
- Done: The shared “Who does it” picker is used for giving each requested version to an agent.
- Done: An agent can put a picture or a screen on the canvas, and it never covers what is there.
- Done: A new version of a screen keeps its place, its number and its notes.
- Done: "Make a picture" works with a model of any key that can make pictures, shows the price first if it is known, and can be stopped.
- Done: Two to six versions can be asked for at once, from one agent or several, and each says who made it.
- Done: Without a paid key everything else on the canvas still works.

### 8/15

- For: The owner points at a part of a screen instead of describing it.
- Done: Editing in place, spacing, type, corners, borders, pictures and several parts share Before and one Save.
- Done: A later agent version cannot silently replace a hand edit or move an unfinished note to another button.
- Done: Unsent notes and strokes survive a reload and a missing picture can be retried.
- Done: The part below the pointer has an outline and a name, and a click selects it.
- Done: A part can get a note, a drawing on it, or a wish that goes to an agent.
- Done: The agent gets the picture of that part with and without the drawing, and the part in words.
- Done: The text and the color of a part can be changed without an agent, as a new version.
- Done: All of it can be reached with the keyboard, through the list of things.

### 8/16

- For: All screens of a project look as if they belong together.
- Done: Spacing, shadows, sources and guidance travel with the look, including a DESIGN.md round trip.
- Done: A dropped HTML file is cleaned, and every agent asked for an opinion has an assignment.
- Done: The shared “Who does it” picker is used for asking several agents for opinions on a drawing.
- Done: A project has named colors, fonts, sizes and parts, made by hand, from a picture or from its CSS files.
- Done: Changing a color changes each screen that uses it.
- Done: An agent reads the look with one command and finds it in its brief.
- Done: Several agents can be asked for their opinion of a screen, and they write notes and change nothing.

### 8/16a

- For: The owner can ask for a screen without naming it or describing every state by hand.
- Done: The first sentence names the canvas, and the owner can change the name.
- Done: The owner sees who gets each alternative and can answer questions before drawing starts.
- Done: Starting points, differences, four extra states and bounded sliders work without running screen code.
- Done: Lasting remarks reach the builder and all screens can be saved in order as one PDF.

### 8/17

- For: A picture can be touched up where it lies, without another app.
- Done: The Mac takes out a background by itself, and nothing leaves the Mac for that.
- Done: Crop, turn, mirror, shapes to cut into, filters with a strength and the usual sliders work.
- Done: Brush, eraser, fill and picking a color work.
- Done: The original stays, can be compared, and can be brought back at any time.

### 8/18

- For: What was drawn can be used outside of the canvas, and stays up to date there.
- Done: A canvas, a frame or a selection can be saved as PNG, SVG and `.excalidraw`, and a screen as HTML.
- Done: Drawing files can be dropped onto a canvas. The project look task covers HTML import.
- Done: A canvas can be sent to a chat, a room, an issue or a page, once or linked to its newest state.
- Done: A chat that a canvas belongs to gets the newest picture with the next message, once for each change, and says so before.
- Done: An agent never sees a canvas through a chat that it may not see otherwise.

### 8/19

- For: A finished design becomes work, and nobody has to explain it again.
- Done: The exact pick, selected criteria and both links survive filing or attaching to an existing issue.
- Done: Search and Inbox lead to the right screen. “Not yet” reaches the named agent and waiting ends with a reason.
- Done: Each destination says what follows changes and what stays fixed.
- Done: A page in Docs and an issue can show a canvas, a frame or a screen.
- Done: "Build this" makes an issue with the screen, its picture, the look and the open notes.
- Done: The agent that takes the issue finds all of that in its brief.
- Done: What was built can be put beside the design.

### 8/20

- For: Work on a screen can begin with the one that is there.
- Done: A page from the app's browser can be put on a canvas as a picture.
- Done: A page of this Mac can be put there as a screen with its parts, and none of its scripts run.

### 8/21

- For: It is known where building a screen together still gets stuck.
- Done: One real screen of Nonlinear has gone the whole way, and each stop is written down.
- Done: The owner has done the same with a screen of their own.

### 9a/1

- For: Every page of planning has the owner's yes in both sizes, light and dark.
- Done: The plan was read against today's code and corrected.
- Done: Linear's own pages were read again for each part, and what is new there is written down.
- Done: The small and the dark pages, and those that the plan still names, are drawn.
- Done: Every drawing was looked at in both window sizes, and its text can be read on its ground.
- Done: The owner has said yes or no to the new drawings and has answered the questions that are open.

### 9a/2

- For: Agents don't start on work that is too big or that isn't meant to begin yet.
- Done: A new estimate has to be a step on the team's scale.
- Done: An estimate that was there before the scale stays as it is.
- Done: Switching estimates off hides them and loses none.
- Done: A brief says when a piece is too big.
- Done: `non next` leaves out projects that are only drafted or paused.
- Done: Claiming an issue in such a project is refused with the reason.
- Done: Whoever works in a project when it is paused goes on.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Does a paused project stop its agents?
- Pick: No new work begins there, and who is at it finishes
- Choice: Everything stops at once
- Choice: Nothing changes for agents, as today
- Because: Half-done work is worse than work that is finished an hour later.

### 9a/3

- For: Whoever files an issue is asked for what will be needed later.
- Done: Templates use the shared “For” picker for who gets a template by default and “Who does it” for assigning its work.
- Done: A template fills in what wasn't said, and never what was.
- Done: An agent that names no template gets the one that is meant for agents.
- Done: A form names every answer that is missing at once.
- Done: An agent that can't know an answer says so, and the issue is made.
- Done: Sub-issues in a template come along under the right parent.
- Done: A template for a project brings its milestones with their days.
- Done: A form in which nothing was filled in makes no issue.
- Done: All other tests that the plan names for this task pass, too.

### 9a/4

- For: What the owner would do with each new issue happens by itself.
- Done: The shared “Who does it” picker chooses the agent assigned by a rule for new issues.
- Done: Automations run from top to bottom, and the upper one wins.
- Done: The history says which automation changed something.
- Done: One undo takes back a change and what automations made of it.
- Done: An undo sets off no automation.
- Done: If an automation fails, the agent's change stays as it was.
- Done: Two automations that would wake each other for ever come to an end.
- Done: No automation lets something from outside out of triage.
- Done: All other tests that the plan names for this task pass, too.

### 9a/5

- For: Agents can report whatever they find, and the owner's board doesn't fill up with it.
- Done: The shared “Who does it” picker chooses the one agent who can help sort Triage.
- Done: What an agent finds waits in triage, and the agent goes on with its work.
- Done: A part of an issue that the agent has doesn't have to wait.
- Done: Nobody lets their own finding through.
- Done: An issue in triage can't be claimed.
- Done: Whoever filed an issue is told why it was declined.
- Done: A duplicate hands its files and comments over by a link.
- Done: An issue that was put away comes back on its day, or when something happens on it.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Does what agents file on their own wait for your yes?
- Pick: Yes, in each team that has more than one agent
- Choice: No, as today
- Choice: Yes, in every team
- Because: Parts of an issue that an agent has don't wait.
- Question 2: May one agent sort Triage for you? It never decides on what it filed itself or on what came from outside.
- Pick: Yes, once I have looked at its suggestions for two weeks
- Choice: Yes, from the start
- Choice: No
- Because: You see each decision, and one press takes it back.

### 9a/6

- For: Nonlinear proposes what similar issues had, and says from where it knows.
- Done: A suggestion says how many similar issues it rests on, and names them.
- Done: If the similar issues are in another team, that team is suggested.
- Done: Suggestions can be asked for on any open issue.
- Done: Issues that were declined or are in the trash don't count.
- Done: An issue from outside gets suggestions, but none rest on it.
- Done: A suggestion that was turned down doesn't come back.
- Done: An agent's suggestion has its name and changes nothing by itself.
- Done: All other tests that the plan names for this task pass, too.

### 9a/7

- For: The owner goes through what came in within minutes, and lets what they do often happen by itself.
- Done: The shared “Who does it” picker is used for giving an issue to an agent in Triage.
- Done: Triage has one line in the sidebar under "All issues", with the number that waits, and only if a team uses it.
- Done: If several teams use it, the page has a part for each.
- Done: One key each takes an issue, declines it, finds its duplicate or puts it away, and the next one opens at once.
- Done: What came from outside is marked, and can't be taken together with others in one go.
- Done: Every suggestion has "Accept", "Edit" and "Decline", and one by an agent also stands in the Inbox under "Suggested".
- Done: The pages show real issues and automations, and none that are made up.
- Done: The page "Automations" has one line for each thing that happens by itself, for this team or for all.
- Done: All other tests that the plan names for this task pass, too.

### 9a/8

- For: A project is split into steps with days, and it is seen what a delay moves.
- Done: An issue can only be in a milestone of its own project.
- Done: The progress of a milestone counts finished issues, and says beside it how many are begun.
- Done: `non next` offers issues of the present milestone first.
- Done: A brief names the milestone and what it is for.
- Done: A milestone can become a project and takes its issues along.
- Done: Projects can't wait for each other in a circle.
- Done: Moving a project moves those that follow it.
- Done: All other tests that the plan names for this task pass, too.

### 9a/9

- For: The numbers about a project say what was so on that day, and never guess.
- Done: For any day in the past the numbers say what was there then.
- Done: A change that was undone still counts on the days between.
- Done: An issue that changed projects counts where it was on that day.
- Done: For the time before Linear's data came, only new and finished issues are known, and the page says so.
- Done: An issue that was emptied from the trash is named as unknown.
- Done: Every point in the graph opens its issues.
- Done: Without enough whole weeks there is no speed, and the page says why.
- Done: All other tests that the plan names for this task pass, too.

### 9a/10

- For: Writing how a project goes takes a minute, because the numbers are there already.
- Done: Each number in an update names its issues.
- Done: An issue that was finished and opened again doesn't count as finished.
- Done: An update counts from where the last one ended.
- Done: An agent can draft an update, and only the owner publishes it.
- Done: A draft says what has happened since it was written.
- Done: If somebody writes "On track" while a milestone is late, both stand there.
- Done: Whoever leads the project hears when an update is due.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May an agent publish the update of a project?
- Pick: Not at first. It drafts, and I press "Publish"
- Choice: Yes
- Because: You can give that right away later.

### 9a/11

- For: One look at a project says how far it is and when it will probably be done.
- Done: The tab "Plan" opens with the goal, the milestones, the latest update and the graph.
- Done: Milestones can be put in order and issues dragged onto one, also by keyboard.
- Done: Each line in the graph has words at its end, and never color alone.
- Done: Pointing at a week or going there by keyboard says its numbers, and Enter opens the issues.
- Done: A sentence below says between which days the project will be done if it goes on as in the last weeks.
- Done: An agent's draft of an update says who wrote it, and "Publish" is the owner's press.
- Done: The pages show real projects, and none that are made up.
- Done: All other tests that the plan names for this task pass, too.

### 9a/12

- For: What has to be done again and again comes by itself, and never piles up.
- Done: The shared “Who does it” picker is used for giving out each repeating issue, including named agents in turn.
- Done: The next day is worked out by the calendar, also at the end of a month.
- Done: Three Mondays that were missed make one issue.
- Done: No new one is made while the last one is open.
- Done: It doesn't wait in triage, because the owner has set it up.
- Done: If its template is in the trash, it stops and says so.
- Done: A changed template counts from the next one on.
- Done: What comes back is a line among the automations, and not a list of its own.
- Done: All other tests that the plan names for this task pass, too.

### 9a/13

- For: The owner hears from several agents how big a piece is before it is begun.
- Done: The shared “Who does it” picker is used for asking agents for estimates.
- Done: Nobody sees a number before the vote is over.
- Done: Voting takes no issue away from anybody.
- Done: The agents that are asked hear of it once, with their next command.
- Done: The vote ends at its time with those who have voted.
- Done: Each has one vote and can change it until the end.
- Done: A number that isn't on the scale is refused, and the steps are named.
- Done: If the votes are far apart, the lowest and the highest show with their reasons, and no average.
- Done: All other tests that the plan names for this task pass, too.

### 9a/14

- For: The owner sets up recurring issues and estimates without a command.
- Done: The shared “Who does it” picker is used for choosing agents for repeats and estimates.
- Done: "Make it come back" is in the menu of an issue and in "New issue".
- Done: A sentence below the choice names the next three days.
- Done: It is a line on the page "Automations", which says when it comes next or why it waits, and "Make one now" makes one at once.
- Done: Chosen issues, or all that a view shows, can be put to a vote together.
- Done: If all say the same, "Take" sets the estimate, and nothing does before that.
- Done: The owner votes, too, without seeing the others.
- Done: The pages show real issues and votes, and none that are made up.
- Done: All other tests that the plan names for this task pass, too.

### 9a/14b

- For: The owner can hear independent advice on an idea and choose how to proceed.
- Done: An issue, Docs page, chat or room message and the command menu open the same window. A new idea goes to Triage when sent.
- Done: The usual picker offers three agents from different AIs, a team or everyone. The owner sees how many will read the project and can change what they read, how long to wait and whether there is a second round, which says in words what it does.
- Done: Agents can only read. Until the round closes only progress is visible, even if a second round was asked for.
- Done: Each opinion gives a recommendation, reasons, steps, size, biggest risk and linked sources or says nothing was read.
- Done: Agreement, differences and up to three decisions link to the agents behind them. The dissenting opinion comes first and the count decides nothing.
- Done: The owner can ask again with a change, defer, decline or preview a plan from an opinion or their own words. Only confirmation saves the description, “Done means” and sub-issues. No work starts from an opinion.
- Done: All four tests named in the plan pass.

### 9a/15

- For: A team that likes to work in fixed weeks can do so, and the others see nothing of it.
- Done: Cycles never overlap, and every gap between them is shown.
- Done: A longer cycle makes the next one shorter.
- Done: What isn't finished moves on when a cycle ends.
- Done: An issue that has moved on three times says so.
- Done: What came into a cycle after its start is told apart.
- Done: If the Mac slept over the end of two cycles, both are closed rightly.
- Done: The numbers of a finished cycle never change.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: In a cycle, are agents offered only what is in the cycle?
- Pick: No, that comes first and then the rest
- Choice: Yes, only that
- Because: Otherwise agents stand still on Thursday.

### 9a/16

- For: Several projects that serve one aim are seen together.
- Done: A project can be in two initiatives and counts once in each.
- Done: An initiative also holds the projects of those below it.
- Done: How far it is comes from the projects in it.
- Done: How well it goes is said by somebody and never worked out.
- Done: An agent reads the aim in its brief.
- Done: A project that is only a draft isn't named to an agent.
- Done: A milestone that becomes a project stays in the initiative.
- Done: All other tests that the plan names for this task pass, too.

### 9a/17

- For: The owner sees what is planned for the coming weeks and months, also in their own calendar.
- Done: "Cycles" and "Roadmap" have a line in the sidebar under "All issues", each only where it is switched on.
- Done: The page "Roadmap" says what an "Initiative" is, behind a little "i".
- Done: The running cycle says how many issues were in it at the start and how many came later.
- Done: The next cycle says how many the team usually finishes, and shows when more is planned.
- Done: Issues get their cycle by a key, by dragging, or many at once.
- Done: A calendar program can read the file with the dates of cycles, projects and milestones.
- Done: The pages show real cycles and initiatives, and none that are made up.
- Done: All other tests that the plan names for this task pass, too.

### 9a/18

- For: A team that planned in Linear finds its plans again in Nonlinear.
- Done: Milestones, cycles, updates and templates all arrive, and bringing them twice changes nothing.
- Done: Each issue is in the milestone and the cycle that it had.
- Done: An update keeps its day, its words and who wrote them.
- Done: A finished cycle shows what is known of it.
- Done: A template that can't be read whole is kept as text.
- Done: What was changed in Nonlinear since isn't written over.
- Done: The report counts what came and what didn't.
- Done: What has to be set up by hand is named.

### 9a/19

- For: Planning is tried for a made-up fortnight and by the owner before it counts as done.
- Done: In a made-up fortnight three agents file 60 issues, a project goes through three milestones and a cycle ends, and every number is right.
- Done: With 5,000 issues and 100 automations filing an issue and `non next` each stay under 100 ms.
- Done: After 200 hard stops around the end of a cycle and an automation nothing is lost or done twice.
- Done: A fresh agent has tried to get its own finding through triage, and what it found is mended or written down.
- Done: The owner has used triage, an automation, a template and an update without a manual, and each place where they stopped is written down.
- Done: The rows for planning in `docs/linear-parity.md` say what is done.

### 9a/20

- For: What only a group of people needs from planning is there when Nonlinear is shared.
- Done: It has a page of its own with files and tests before it is begun.
- Done: Several people sort Triage in turn, with days on which somebody is away.
- Done: A team can own an initiative, and a private one is named only to those who may see it.
- Done: An initiative can show under two others.

### 9b/1

- For: Every page for automations and reports has the owner's yes, and what Apple and GitHub don't document is known.
- Done: The plan was read against today's code and corrected.
- Done: Each question that the plan leaves open was tried, and what happened is written down.
- Done: Automations, targets, reports, insights and dashboards are drawn in every state that the plan names, light and dark, in both sizes.
- Done: Every drawing was looked at in both window sizes, and its text can be read on its ground.
- Done: The owner has said yes or no to each group of drawings and has answered the questions that are open.

### 9b/2

- For: The owner sees what an automation would have done before it does anything.
- Done: Every interval, calendar choice and valid cron line predicts the same five times that actually run.
- Done: A new match, pull request event, finished chat or way and renewed allowance each count once.
- Done: The shared “Who does it” picker is used for giving work to agents by event or on a schedule.
- Done: Each kind of beginning is set off by its own event and by no other.
- Done: An issue that begins to fit an automation sets it off once.
- Done: When the last sub-issue is finished, the issue above it hears of it.
- Done: An issue counts as quiet only if nobody touched it or its sub-issues.
- Done: What another program sends along is treated as text from outside.
- Done: Three mornings that were missed are made up for by one run.
- Done: The trial on the past says what would really have happened, and changes nothing.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Which of the ready automations are switched on at the start?
- Pick: "Tell me when a check was sent back twice" and "A fact to check again makes an issue"
- Choice: None
- Choice: All of them
- Because: These two only tell you something and change no work.

### 9b/3

- For: An issue moves on when it has what the next step needs, and nobody has to remember what that is.
- Done: An agent's new issue that lacks something goes to the backlog and says what is missing.
- Done: The owner is asked for what is missing and can go on anyway.
- Done: If "Done" is refused, everything that is missing is named together with the line to type.
- Done: At "Done" only things are asked for that an agent can add itself.
- Done: Issues that were there before stay where they are.
- Done: An automation that moves an issue is held back by the same questions.
- Done: So is a merge.
- Done: All other tests that the plan names for this task pass, too.

### 9b/4

- For: Work that goes into a repository without a pull request is seen, too.
- Done: A commit on the main branch with an issue's ID counts like a merge without checks.
- Done: A commit that came with a pull request counts once.
- Done: Only commits since the repository was added count.
- Done: The first branch check that fits a branch counts.
- Done: A branch check that can't be read is refused when it is saved.
- Done: A merge into a side branch doesn't finish an issue.
- Done: A commit that takes the work back opens the issue again.
- Done: All other tests that the plan names for this task pass, too.

### 9b/5

- For: Work that always comes up in the same way files itself, and only once at a time.
- Done: The shared “Who does it” picker is used for assigning work filed by an automation.
- Done: An issue that an automation makes is like any other.
- Done: Its brief says why it is there.
- Done: While it is open, no second one is made.
- Done: What an automation made doesn't set it off again.
- Done: If the agent that should get it has retired, nobody gets it, and the issue says so.
- Done: An issue that began with something from outside waits in triage.
- Done: Words from outside are quoted and marked.
- Done: All other tests that the plan names for this task pass, too.

### 9b/6

- For: The owner builds an automation as a sentence that they can read aloud.
- Done: The picker always gives five upcoming times in words, including under a valid cron line.
- Done: Four new starting points stay off and each automation says whether it starts an agent and with what limit.
- Done: The shared “Who does it” picker is used for choosing who gets an issue in the automation editor.
- Done: An automation reads as one sentence, and each part of it can be pressed to change it.
- Done: "What would it have done?" lists the last 30 days, and has to be opened once before the switch works.
- Done: "Try it on an issue" says "Nothing was changed".
- Done: "Take back what it did today" is one undo.
- Done: One that was switched off by an error stands at the top with the reason.
- Done: The history of an issue names the automation that changed it, with a link.
- Done: "Required before moving" and "Branch checks" stand together under "Reviews", and say how many open issues lack something now.
- Done: All other tests that the plan names for this task pass, too.

### 9b/7

- For: What is urgent doesn't lie around until somebody happens to see it.
- Done: If several targets fit an issue, the first one counts.
- Done: The time runs from the moment at which the issue came under the target.
- Done: A target that was set by hand is changed only by hand.
- Done: If the priority is lowered, the target ends and doesn't count as missed.
- Done: A new target leaves older issues alone.
- Done: An issue can have a due date and a target, and the earlier one shows.
- Done: Time in which the issue waited for the owner is shown beside it.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: How long may something wait before you hear of it?
- Pick: Urgent: taken within 1 hour and done within 24. High: done within a week. The rest: no target
- Choice: No targets
- Choice: Others, which I will name
- Because: It is a first guess, and you can change it any day.

### 9b/8

- For: The owner sees on the card how much time is left.
- Done: A mark says it in words, such as "Taken within 40 minutes" or "Missed by 2 hours", the same in the list, on the board and on the issue.
- Done: It counts down by itself without the row jumping.
- Done: Issues can be filtered, grouped and put in order by it.
- Done: A target can be set or taken away by hand in the issue's menu.
- Done: The settings show each target as a sentence and how many were met last month.
- Done: Settings > Notifications says how the owner is told.
- Done: A thousand such rows use no measurable time while nothing changes.

### 9b/9

- For: Every page that shows a number about the work shows the same one.
- Done: Each number is counted as the plan's table says.
- Done: An issue with two labels is in both bars and once in the sum.
- Done: A status that got another name still counts as the same one.
- Done: What a number leaves out is named with its issues.
- Done: With fewer than five issues no middle value is shown.
- Done: "Usage and stats" says the same as before.
- Done: An update, a report and a chart say the same number.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May the numbers about the work compare agents?
- Pick: Yes, without a ranking
- Choice: No
- Because: It shows which model is good at what.

### 9b/10

- For: The owner asks a question about any list and gets a picture, and the issues behind it.
- Done: The shared Usage and stats chart and daily table match in both units, with the same period comparison and separate key spend.
- Done: Any list has "Insights" at its right, about exactly what the list shows.
- Done: Only what makes sense together can be chosen.
- Done: Counts are drawn as bars, times as dots and days as areas, without asking.
- Done: The sentence above the chart says in words what is seen.
- Done: A press on a bar shows its issues in the list beside it.
- Done: Each bar and dot can be reached by keyboard and is read out with its value.
- Done: What was left out stands below, with the reason and the number.
- Done: All other tests that the plan names for this task pass, too.

### 9b/11

- For: The questions that the owner asks each week stand on one page, already answered.
- Done: The filter of the page and that of a tile both count.
- Done: If the project of a tile is in the trash, the tile says so, and the others go on.
- Done: A tile from a newer version is shown as unknown and never written over.
- Done: Undo brings a tile back.
- Done: An agent can read a dashboard by its name.
- Done: "Add to a dashboard" stands at every chart.
- Done: Tiles can be moved and made wider, also by keyboard.
- Done: All other tests that the plan names for this task pass, too.

### 9b/12

- For: The owner knows how many hours of work went into something, for themselves or for a client.
- Done: A minute of one agent is counted once.
- Done: Two agents who work on two issues for an hour are two hours.
- Done: Time in which the Mac slept is left out.
- Done: Work past midnight is split at midnight.
- Done: A correction stands beside what was measured.
- Done: A correction to less than nothing is refused.
- Done: The sum is exactly the sum of its lines.
- Done: All other tests that the plan names for this task pass, too.

### 9b/13

- For: The owner reads once a week what happened, and nothing is told twice or left out.
- Done: A report holds exactly its days.
- Done: Two reports in a row leave nothing out and tell nothing twice.
- Done: The report on a finished project has its whole course.
- Done: A report on a week says what changed since the one before.
- Done: A day on which nothing happened makes no report.
- Done: If the Mac was off, the report comes when it is on again.
- Done: An agent writes only the words of a report and never a number.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Which reports come by themselves, and when?
- Pick: One for everything, each Monday at 8:00
- Choice: None
- Choice: One each day
- Because: "While you were away" does it for a day.

### 9b/14

- For: A report reads like a short letter, and hours can be put right.
- Done: A report says from top to bottom what waits for the owner, what was finished, what is stuck, what was late and what is out.
- Done: Every number opens its issues, and "back" leads to the same place.
- Done: What was counted and what somebody wrote can be told apart.
- Done: Two reports can be laid beside each other.
- Done: When reports come is set as a sentence that names the next three days.
- Done: The hours of a week show by day and by project, label or agent.
- Done: A correction is made in its cell, asks why, and shows both numbers.
- Done: All other tests that the plan names for this task pass, too.

### 9b/15

- For: The owner can say of each issue whether people have it already.
- Done: An issue belongs to the first release that has its commit.
- Done: If ten pull requests went into one commit, all their issues are there.
- Done: Work that was taken back isn't in the release.
- Done: If only a part of an issue is in, the release says so.
- Done: An issue that is tied to its pull request later joins, too.
- Done: The first release begins where the owner says.
- Done: A release that was withdrawn no longer counts as out.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Does "Done" wait until something is out in a release?
- Pick: No. The card says "Not out yet" or "Out in 1.4"
- Choice: Yes
- Because: "Done" goes on meaning that somebody checked it.

### 9b/16

- For: Telling people what is new takes minutes, and nothing private slips into it.
- Done: Agents can draft release notes with `non release NAME --notes --text -`. Only the owner can approve them.
- Done: The draft holds what was finished and why.
- Done: Each line names its issue.
- Done: What the draft doesn't mention, and what has no issue, is listed.
- Done: An agent writes the draft, and only the owner approves it.
- Done: Names of agents, projects and people are pointed out before the text leaves.
- Done: The agent sees which words came from outside.
- Done: Several releases can become one text.
- Done: All other tests that the plan names for this task pass, too.

### 9b/17

- For: What is out, what isn't, and what comes next stands on one page.
- Done: A row of releases is set up in four steps, and shows what it found before it is saved.
- Done: A release lists its issues by project, and says how many commits name no issue.
- Done: "Done, not out yet" is a filter and the list at the top.
- Done: A card says in which release its work is out.
- Done: A planned release has a day and shows what won't be ready.
- Done: No button here publishes anything, and the page says where that is done.
- Done: The draft marks what sounds private right beside the line.
- Done: All other tests that the plan names for this task pass, too.

### 9b/18

- For: The owner sees whether a piece is still a riddle or only takes time.
- Done: Each place on the hill says who put it there and when.
- Done: No place is worked out from counts.
- Done: One that hasn't moved says since when.
- Done: A piece can go back down, and that is shown.
- Done: Whoever leads the project is asked for it together with the update.
- Done: Finished pieces leave the hill.

### 9b/18b

- For: A change on a page can start something, just as a change on an issue can.
- Done: An automation begins once the page has rested, and not at each letter.
- Done: What an automation wrote itself doesn't set it off.
- Done: A private page tells only its owner.
- Done: The day on which a page has to be checked can start an automation.
- Done: Words from the page are quoted and marked.
- Done: The trial on the past knows the versions of a page.

### 9b/19

- For: Small chores can be done by an agent without the owner starting it, and never at a price they didn't agree to.
- Done: A saved way starts once, and its steps, usage, limit and reason for stopping are visible.
- Done: A message goes to the chosen chat or room and only an owner-entered project command approved on the Mac can run.
- Done: The shared “Who does it” picker is used for starting agents from an automation.
- Done: It is off until the owner says yes to this one automation.
- Done: Nothing from outside ever starts an agent.
- Done: If it isn't known how much of the AI plan is left, none starts.
- Done: It never uses paid credits, unless the account allows that.
- Done: The owner has read one page on who could set off such a run.
- Done: The owner has said yes to one such automation and has watched it for a week.
- Done: It changes only what the automation allows.
- Done: All other tests that the plan names for this task pass, too.

### 9b/20

- For: Automations and reports are attacked and used by the owner before they count as done.
- Done: The same question gives the same number on every page.
- Done: With 100 automations and 3 fast agents no answer of `non` takes 100 ms longer, and after 200 hard stops none has run twice or got lost.
- Done: A fresh agent has tried to set something off from outside, and what it found is mended or written down.
- Done: The releases of a real repository match GitHub's own list, compared by hand.
- Done: The owner has made an automation, found the slowest bugs and read a report without a manual, and each place where they stopped is written down.
- Done: The rows for this in `docs/linear-parity.md` say what is done.

### 9b/21

- For: Several people can share targets, releases and dashboards once Nonlinear is shared.
- Done: It has a page of its own with files and tests before it is begun.
- Done: Targets count working days, with each person's days off.
- Done: The stages of a release each have somebody who looks after them.
- Done: Dashboards of one's own stand beside shared ones.
- Done: It can be said who may make automations.

### 9c/1

- For: The owner has seen how a review will look, and it is known what a reviewing agent can do.
- Done: The plan was read against today's code and corrected.
- Done: Every page of a review that the plan names is drawn, light and dark, in both window sizes.
- Done: The owner has looked at the drawings and has said yes. Before that nothing is built.
- Done: What isn't sure about the AI programs and GitHub was tried, and the result is written down.

### 9c/2

- For: The owner sees first what matters in a change, and how careful one has to be with it.
- Done: Every changed file has one kind, such as code, test or words.
- Done: An exception in the team's settings takes a mark away from a file.
- Done: A mark never makes a change look less risky.
- Done: Marks that the pull request itself brings along don't count.
- Done: The risk is that of the riskiest part, and every reason is named.
- Done: A change of words alone counts as small.
- Done: Code without a test counts as one step riskier.
- Done: All other tests that the plan names for this task pass, too.

### 9c/3

- For: What an agent says about a change is held against the change itself.
- Done: An explanation without real lines of the change is refused.
- Done: Files that nobody explains are named by Nonlinear.
- Done: A part that nobody asked for comes first.
- Done: After a new commit only those parts count as old that it touched.
- Done: Whoever worked on a change can't review it.
- Done: An agent of another family of models goes first, if one is on shift.
- Done: As long as something is open that must be mended, the pull request isn't clean.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: A review says that something must be mended. Is the pull request still "Clean"?
- Pick: No, until it is mended or an agent without a part in it says why it isn't true
- Choice: Yes, it is only a hint
- Because: Agents merge what is clean. To accept a true finding is yours.

### 9c/4

- For: A review is work like any other: an agent takes it, does it, and hands it in.
- Done: Whoever worked on the change is refused, with the reason.
- Done: A review in the form that `non` prints is taken as it is.
- Done: If a line number is wrong, the agent is told which, and the rest is kept.
- Done: Handing in the same review twice counts as one.
- Done: Titles and messages with orders in them are quoted and marked.
- Done: `non next` offers reviews only if the team has switched that on.
- Done: The author finds the review's findings with `non notes`.
- Done: With Nonlinear closed, the review stays in its file.

### 9c/5

- For: A change can be explained at once, by a model that can do nothing but read it.
- Done: The model gets the change, and is told what was left out of it.
- Done: No file with passwords and no key goes to it.
- Done: Words in the change that pose as Nonlinear's own stay marked as part of it.
- Done: It has no tools.
- Done: An answer in the wrong form is asked for once more, and then shown as plain words.
- Done: An account that never worked on this repository isn't offered.
- Done: If more than 80 percent of the plan is used, it doesn't begin.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Who writes the guide to a change, if two families of models have room?
- Pick: The family that didn't write the code
- Choice: The one with more room
- Because: Whoever wrote it often misses the same thing twice.
- Question 2: May code of a private repository go to a model for a quick read?
- Pick: Yes, only to accounts that already work on that repository
- Choice: No
- Because: Your agents send it there already, by the same accounts.

### 9c/6

- For: The owner reads what a change does, why, and how to see it, without reading code.
- Done: A pull request with a guide opens on the guide, and one without has "Explain this to me".
- Done: "Read: 2 of 4" counts only the parts that the owner marked as read.
- Done: Before a model is asked, the page says what goes out and to which account.
- Done: Each part says what will be different, why, what could go wrong and how to see it, and "Show the code" opens its lines.
- Done: "Done means" stands beside it, and a line that nobody claims is named in words.
- Done: Files that nobody explains are listed.
- Done: A part that is out of date says so.
- Done: All other tests that the plan names for this task pass, too.

### 9c/6b

- For: The owner begins with what holds up the most, and decides what happens with each finding.
- Done: The shared “For” picker is used for rules for reviewers.
- Done: Findings are sorted into "must", "should", "think" and "Wrong before this change".
- Done: A rule for reviewers is written on the page "Rules", and can be tried on one pull request before it is on.
- Done: Rules that nobody looked at are named.
- Done: The list begins with what holds up the most, then with what is riskiest, and an entry can be put aside.
- Done: Tests and files that programs made are folded, and the page says how many lines it leaves out.
- Done: Each finding can be sent to the agent, asked about, called untrue or accepted with a reason, or made into an issue.
- Done: The pull request column in the Reviews differences table starts at "The same" and counts for the next review.
- Done: All other tests that the plan names for this task pass, too.

### 9c/7

- For: Changes that build on each other are never merged in the wrong order.
- Done: Pull requests that build on each other are known by GitHub or by their branches.
- Done: One of them is clean only if all below it are.
- Done: If it lacks the newest commit of the one below, the page says so.
- Done: When the lowest is merged, the next one becomes the lowest.
- Done: One that was closed in the middle is named.
- Done: A circle, or two that build on the same one, count as no chain.
- Done: If GitHub ran no checks further up, the page says why.
- Done: All other tests that the plan names for this task pass, too.

### 9c/7b

- For: The owner sees at which place of a chain a pull request stands and what goes along with it.
- Done: A chain is one line in the list and can be opened.
- Done: Each card says its place, such as "2 of 3".
- Done: Those below and above stand over the change, each with its state, and one key goes to the next.
- Done: Before a merge each one that goes along is named.
- Done: There is a warning before a merge that wouldn't reach the main branch.
- Done: A gap in the chain is said in words, with a link.

### 9c/8

- For: Reviews don't have to be asked for, and don't eat up an AI plan.
- Done: With "Never" no review starts by itself.
- Done: With "When ready" one starts once for each pull request, after its checks passed, and never for a draft.
- Done: With "Each push" one starts after 10 quiet minutes and reads only what changed.
- Done: If the day's number is reached, the next one waits until tomorrow and says so.
- Done: When the share of the plan for work that starts by itself is used, it waits until the plan starts anew.
- Done: A pull request by a stranger never starts one.
- Done: After the Mac slept through twenty pushes there is one review.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May a review start by itself?
- Pick: Only where I switch it on, once for each pull request that is ready, at most 10 a day
- Choice: No, I press or an agent takes one
- Choice: Yes, everywhere
- Because: Each review uses some of a plan.

### 9c/9

- For: It is known from real changes what a review finds, and what it misses.
- Done: A fresh agent has attacked it with pull requests that try to talk a reviewer into praise or hide a change.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: Twenty pull requests that were merged long ago are reviewed again, and it is written down what was found, missed and wrong.
- Done: The owner has read five guides without help and could say what will be different.

### 9c/10

- For: The owner understands a change on the phone, and it is merged only if it is still the same one.
- Done: Without the owner's yes on the Mac there is no "Merge" anywhere.
- Done: "Ask … to merge it" writes a comment to the agent that has the issue.
- Done: With that yes a pull request is merged only if it is clean at that very moment.
- Done: If there is a newer commit than the one on the screen, merging is refused and says what is new.
- Done: A press in the evening that the Mac gets in the morning counts only if nothing has changed.
- Done: The last button needs a second press that says what goes where.
- Done: The owner has said yes, in their own words, to merging from the phone, after this part was attacked once more.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May Nonlinear merge after your press?
- Pick: Yes, only when it is clean, and after the attack on this part
- Choice: No, the button asks the agent to merge
- Because: Linear has such a button too, also on the phone.

### 9c/11

- For: A group of people can share reviews and see who still has to approve.
- Done: Each row of the plan's table is a pull request of its own, with the test that it names.
- Done: A review can be asked of a person or a team, and counts in the badge only if that is switched on.
- Done: A pull request that belongs to no issue is offered and never linked by itself.
- Done: Another tool's mark can raise how risky a change looks, and never lower it.
- Done: Approving by itself is off as long as author and reviewer use the same account.

### 9d/1

- For: The owner has seen how requests will look, and it is known in which ways they can come in.
- Done: The plan is read against the code and the plans that it touches.
- Done: Every page that the plan names is drawn.
- Done: It is written down what the Mac allows for pictures and films of the screen.
- Done: It is known what is in a mail that is dragged in from Mail and from a browser.
- Done: It is known how the answers of a GitHub form stand in the issue.
- Done: The owner has looked at the drawings and has said yes. Before that nothing is built.

### 9d/2

- For: What people wish for is kept with who said it, and a person can be forgotten completely.
- Done: A request is marked as text from outside everywhere.
- Done: No word and no address from a request is in the history.
- Done: An address only suggests who it is, and the owner confirms it.
- Done: A sender who wasn't confirmed can be forgotten, too.
- Done: A later message about the same thing makes no second request.
- Done: Five people can ask for the same thing, and it is counted as five.
- Done: If its issue moves or goes into the trash, the request stays tied to it.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: What do we keep about people who ask for something?
- Pick: Name and address only if they give them, and "Forget this person" really removes them
- Choice: Nothing about them, only the words
- Because: Before a form is open to everybody, somebody who knows the law where your visitors live should read its sentence.

### 9d/2b

- For: What customers asked for in Linear isn't lost.
- Done: Each customer and request arrives, and bringing them twice changes nothing.
- Done: A request without a customer stays without one.
- Done: A request about a project is tied to that project.
- Done: What they wrote is marked as text from outside.
- Done: What was changed in Nonlinear since isn't written over.
- Done: All other tests that the plan names for this task pass, too.

### 9d/3

- For: The owner shows what is wrong instead of describing it.
- Done: A picture of the screen opens the small window for a new issue with the picture in it.
- Done: "One more picture" adds a second, for before and after.
- Done: What was around it, such as the app and the time, goes along only with a tick.
- Done: A box, an arrow, a pen and a black bar can be drawn, and nothing under the bar can be brought back.
- Done: Enter files it, and Escape asks whether to throw the picture away.
- Done: It can also go to an open issue as a comment.
- Done: Before a film is filed it says that nothing can be covered in it.
- Done: All other tests that the plan names for this task pass, too.

### 9d/4

- For: A mail that somebody wrote to the owner becomes a request without copying anything.
- Done: Mails in plain text and in HTML, in several languages, and forwarded ones are read, and older text below is folded and kept.
- Done: A mail that answers one that is there offers to join that request.
- Done: A mail that a program wrote is marked as such.
- Done: A mail without a sender, or with a false one, is taken and says so.
- Done: A broken or huge mail gets an answer in words within a second and never stops the app.
- Done: No address in a mail is asked for anything.
- Done: Files are listed with their size, and none is kept or opened without a tick.
- Done: All other tests that the plan names for this task pass, too.

### 9d/5

- For: An agent knows that people wait for its work, and learns nothing about them.
- Done: `non view` and the brief say how many people asked for an issue and quote at most three of them.
- Done: `non requests --new` lists requests that belong to no issue yet, without names.
- Done: An agent can suggest an issue for a request, and that ties nothing.
- Done: It can leave a draft of an answer, and that sends nothing.
- Done: It can keep a request that the owner told it in a chat, marked as reported by it.
- Done: No command shows a name or an address, publishes, answers or forgets, as long as the owner hasn't changed that.
- Done: A request with an order in it is quoted and marked.
- Question 1: Do agents see who asked?
- Pick: Their words, yes. Names and addresses not at first
- Choice: Everything
- Choice: Nothing
- Because: An agent needs the wish and not the person.

### 9d/6

- For: Whoever reports something on GitHub is asked for what is needed to help them.
- Done: Each kind of question in a form becomes GitHub's own, and GitHub accepts the file.
- Done: A form that isn't meant for outside gives no file.
- Done: An agent brings the file into the repository by a pull request.
- Done: An issue that was made with it comes back with its answers in the right fields.
- Done: A file that came along is named, and fetched only by a press.
- Done: An answer that proposes a priority or a day sets nothing until somebody takes it.
- Done: An issue by the owner's own account isn't taken for a request.
- Done: All other tests that the plan names for this task pass, too.

### 9d/7

- For: The owner goes through new requests quickly and sees who waits for what.
- Done: Following a customer reports new and completed requests and owner changes. The bell stops it. A merge keeps it once and removal ends it with an Inbox line.
- Done: "Requests" is in the sidebar once there is one.
- Done: A request can be written down by hand from anywhere.
- Done: New requests stand first.
- Done: One key each makes an issue of it, ties it to one, says no, or puts it into the trash.
- Done: If it isn't sure who wrote, the page asks "Maybe …?" and takes one press.
- Done: A request shows on its issue and on its project.
- Done: A person's page has everything they asked for and what became of it.
- Done: All other tests that the plan names for this task pass, too.

### 9d/8

- For: The world can read what a project plans and has done, in words that the owner chose for it.
- Done: An entry begins without public words, and an empty one can't be on the page.
- Done: No title, number, name or label of an issue gets onto the page.
- Done: What the owner was shown is exactly what is published, and if it has changed meanwhile, it is asked again.
- Done: Words that sound private are found, also in capitals, and their place is named.
- Done: Only the five words for how far something is change by themselves, and only if the owner allowed that.
- Done: An entry whose issue is in the trash leaves the page at the next yes, and the owner is told until then.
- Done: Agents write drafts, and nothing of them is on the page before the owner's yes.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May the word on the page of a request change by itself, such as "Planned" or "Done"?
- Pick: Yes, those five words only
- Choice: No, each waits for my press
- Because: Every sentence stays yours.

### 9d/8b

- For: The owner sees the page as the world will see it, before the world does.
- Done: The page stands beside its editor just as it will look.
- Done: Lines that are new, gone or changed are marked, in words, too.
- Done: Each doubt names its place and has "Take it out" and "It is meant to be public".
- Done: An agent's draft is taken over line by line, each with one press.
- Done: The Mac's own question comes last and says how many lines are new.
- Done: "Save as a page…" writes the page into a file that the owner chooses.
- Done: Earlier versions can be looked at.
- Done: An agent can put the file into a repository by a pull request.

### 9d/9

- For: Whoever asked for something hears that it is there, and the owner has hardly any work with that.
- Done: When an issue is done that people asked for, one line in the inbox offers to tell them.
- Done: The same happens when a project is finished.
- Done: A request that belongs to two issues waits until both are done.
- Done: A team that keeps track of releases waits until the work is out, or until the owner doesn't want to wait.
- Done: If somebody writes again, the owner is offered to open the issue again, and nothing opens by itself.
- Done: A draft by an agent is marked as one.
- Done: Nonlinear never says by itself that a mail was sent. The owner presses "I sent it".
- Done: All other tests that the plan names for this task pass, too.

### 9d/10

- For: It is known from two real weeks whether requests are worth a door on the internet.
- Done: A fresh agent has attacked it with requests by mail, by GitHub and pasted, on a test copy only.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has used it for two weeks, and it is counted how many requests became work.
- Done: If fewer than five came in, it is said plainly that the letterbox isn't worth its door yet.

### 9d/11

- For: Before strangers can write to the owner, it is written down what they could try and what stops them.
- Done: Each danger says what somebody wants, what stops them, what stays possible, and which test shows it.
- Done: An agent of another family of models, which didn't write the list, has named what is missing.
- Done: The owner has read the first page.
- Question 1: Is there a letterbox on the internet at all?
- Pick: Not yet. Once people without a GitHub account use one of my projects
- Choice: Yes, now
- Choice: No, never
- Because: Requests by hand, by mail and by GitHub do most of it.

### 9d/12

- For: It is known whether the letterbox costs nothing and can't disturb the phone, before it is built.
- Done: Cloudflare's own pages were read, and it is written down whether one person may have two free accounts and whether a card is needed.
- Done: The letterbox was tried on this Mac without the internet, and the results are written down.
- Done: If a second account isn't allowed, the owner has read what that means and has decided how to go on.
- Done: The owner has put one empty page online, and it is written down whether it behaves there as on this Mac.
- Done: All other steps of this task in the plan are done, too.
- Question 1: In which account does the letterbox stand?
- Pick: A second one on Cloudflare's free plan, only for this
- Choice: The same as the phone
- Because: Then strangers can never stop your phone. Whether one person may have two free accounts is looked up first.

### 9d/13

- For: Strangers can leave a letter, and whoever runs the computer in between can't read it.
- Done: A page that is unknown, switched off or over gives the same answer in the same time.
- Done: A big page comes out whole, also while a new one is being put up.
- Done: If putting up a page breaks off, the old one stays.
- Done: A letter of 16 KB is taken, and one byte more is refused.
- Done: Too many letters within an hour or a day are refused, with a sentence and the time.
- Done: No address of a visitor is kept.
- Done: A letter stays until the Mac has taken it, also for 60 days.
- Done: All other tests that the plan names for this task pass, too.

### 9d/14

- For: Only the owner's Mac can open a letter, and only whoever wrote it can open the answer.
- Done: The server and the browser can each open what the other has sealed.
- Done: A sealed letter that was changed in any way is refused.
- Done: A letter that arrives twice is one request, also after an old backup was put back.
- Done: A letter in a wrong form goes into the trash with a reason and doesn't hold up those behind it.
- Done: The Mac asks for letters once a minute, and less often if none came for a day.
- Done: Without internet nothing is lost.
- Done: If a person is forgotten, their page goes, too.
- Done: All other tests that the plan names for this task pass, too.

### 9d/15

- For: Somebody without any account writes to a project and finds the answer again.
- Done: The form says before its button what is kept and for how long.
- Done: What was typed survives a reload and a lost connection.
- Done: An empty form isn't sent, and says so.
- Done: Nothing that somebody types is run as a program.
- Done: After sending, the page gives a link to keep, and no mail address is written to.
- Done: Behind that link stand how far it is, the owner's answer, and "Add something".
- Done: The page has no cookies and loads nothing from anybody else.
- Done: All other tests that the plan names for this task pass, too.

### 9d/15b

- For: The owner opens the letterbox for a project and closes it again with one press.
- Done: A form can be opened and closed, and has a link and a picture of it to print.
- Done: A client's page can be seen exactly as they see it.
- Done: A client's link is shown once, and the page says so.
- Done: A new link ends the old one.
- Done: An answer goes onto its page with one press.
- Done: The page says how many letters came today and how many were turned away.
- Done: One switch closes the letterbox and says what visitors will then see.

### 9d/16

- For: One page can be read by somebody outside, and nothing else goes along.
- Done: Only what the owner ticked goes out.
- Done: Names and links in it become the words that the owner was shown.
- Done: A later change waits for the next yes.
- Done: Its size is said before it goes.
- Done: It ends when the owner said it would.
- Done: Sharing it again makes a new link.
- Done: Every link that is out stands in one list and can be ended.

### 9d/17

- For: The letterbox opens only after it was attacked and the owner has said yes.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: It was tried with a test copy and made-up letters first, then with people whom the owner knows.
- Done: Cloudflare's numbers are compared with ours.
- Done: The owner has read one page about it, and has said yes to that page.

### 9d/18

- For: Mails about a project become requests without the owner touching them.
- Done: The key for handing in mails can add a request and nothing else.
- Done: A hundred mails at once make a hundred requests.
- Done: If Nonlinear is closed, mails wait for its next start.
- Done: The same mail twice is one request.
- Done: Mails that programs wrote are left out and counted.
- Done: An answer joins its request.
- Done: The owner's own mail makes no customer.
- Question 1: How does mail about a project come in by itself?
- Pick: By a rule in the Mac's Mail program
- Choice: By a domain that I have already
- Choice: Not at all, I drop it in
- Because: It costs nothing and needs no way in from the internet.

### 9d/18b

- For: An address such as "help at my own domain" leads straight into Nonlinear.
- Done: A mail of up to 1 MB is sealed for the Mac and kept nowhere else.
- Done: A bigger one goes back to its sender with a sentence.
- Done: A mail to an unknown address is refused.
- Done: Each team and each template can have an address.
- Done: The limits of the letterbox hold for mails, too.
- Done: Mails that programs wrote are left out and counted, and an answer joins its request.
- Done: Nothing is ever sent from there.
- Done: It was measured that the free plan is enough for a mail of 1 MB, or the limit is lower.

### 9d/19

- For: The owner takes a photo of what is wrong, wherever they are.
- Done: A photo with one sentence becomes an issue, a comment or a request.
- Done: 6 MB arrive once, also over a connection that breaks 20 times.
- Done: The place where a photo was taken is removed on the phone.
- Done: Without internet it waits and says so.
- Done: Half a file never becomes an attachment.

### 9d/20

- For: Requests fit a group of people, too, once somebody else uses Nonlinear with the owner.
- Done: Each row of the plan's table is a pull request of its own, with the test that it names.
- Done: A vote changes no order and is shown as "about".
- Done: A guest sees no customer and no count.
- Done: A file in a request is kept only after a tick.
- Done: Answers by mail stay off as long as there is no free way to send them, and the page says so.
- Question 1: Can visitors vote on the public page?
- Pick: No
- Choice: Yes
- Because: Votes say little with few visitors, and are easy to fake.

### 9e/1

- For: The owner has seen how other programs get in, and each danger of it is named before it is built.
- Done: The plan was read against today's code and corrected.
- Done: Each danger is written down with the test that shows what stops it.
- Done: What isn't sure was tried on this Mac with made-up data, and the results are written down.
- Done: Every page for connections that the plan names is drawn, light and dark.
- Done: The owner has said yes to the drawings and has answered the open questions about connections.

### 9e/2

- For: A program or an agent that may see one team learns nothing about the others.
- Done: No answer has a word of a team that the program may not see.
- Done: Such an issue is answered as if it didn't exist.
- Done: An issue that is probably the same isn't named if it is in a hidden team.
- Done: A relation to a hidden issue shows a number and nothing else.
- Done: Counts leave out what the program doesn't see.
- Done: An issue that moves to a hidden team is gone from then on.
- Done: A program that may only look can change nothing.
- Done: All other tests that the plan names for this task pass, too.

### 9e/3

- For: Each program gets a key of its own that the owner can take back alone.
- Done: The command and MCP tool request a connection without making a key. The agent can read waiting, set up, refused or not finished after the owner acts or closes setup.
- Done: A key stands in no table, log, backup or history.
- Done: A key that was taken back is refused at once, also after an old backup was put back.
- Done: A key that ended on its last day says so, and the day can be changed.
- Done: No agent and no other program can make a key.
- Done: An agent that needs one says what for, and goes on with its work.
- Done: The owner's yes to that opens the page with the fields filled in, and makes no key yet.
- Done: A program can't take the name of an agent.
- Done: All other tests that the plan names for this task pass, too.

### 9e/4

- For: Whoever writes a small program can use Nonlinear from it, and it can't do more than its key allows.
- Done: No address gives what only the window may have.
- Done: The description names every address and field, and real answers match it.
- Done: Going through 1,000 issues gives each once, also while others are added.
- Done: Sending the same change twice does it once.
- Done: A change that rests on an old value is refused and shows the present one.
- Done: More than 60 changes in a minute, or whatever was set, are refused, and other keys aren't slowed down.
- Done: A page in a browser can't use it.
- Done: All other tests that the plan names for this task pass, too.

### 9e/5

- For: Claude, ChatGPT and other apps on this Mac can look into the board, each with its own key.
- Done: An agent of the crew works as before.
- Done: An app has exactly the tools that its key allows.
- Done: A list says how much it left out.
- Done: Text from outside is marked in the answer itself.
- Done: If a key was taken back, each tool says so in one plain sentence.
- Done: A name that isn't known is told which page to open.
- Done: Tools that only look are marked as such.
- Done: Nothing but answers goes to the app.
- Question 1: May AI apps that run only on the web read your board?
- Pick: No, at first. It is a setting
- Choice: Yes
- Because: It needs a door from the internet, which gets an attack of its own.

### 9e/6

- For: The owner sees which programs get in, what each may do, and ends one with a press.
- Done: A connection request offers "Set up…", "No" and "Later". Only the owner can create a key.
- Done: A new program takes three steps, and begins with "only look" and no team.
- Done: The key is shown once and is gone when the page is left.
- Done: Before the button stands what an AI app does with what it reads.
- Done: Single rights are folded away, and each says in words what it allows.
- Done: An agent's wish for a connection stands in "Waiting on you", with what it is for.
- Done: Each program shows what it may do, when it was last here, and what it did today.
- Done: "Take the key back" asks once and works at once.
- Done: All other tests that the plan names for this task pass, too.

### 9e/7

- For: Another program hears what happens in Nonlinear without asking all the time.
- Done: Every change is told once and in order.
- Done: After two days of sleep nothing is lost and nobody is flooded.
- Done: Sixty changes in a minute become two messages in a chat.
- Done: If the other side asks to wait, Nonlinear waits.
- Done: No text from an issue can ring everybody in a chat.
- Done: A long text is looked through for secrets before it is cut.
- Done: A team, a project or a view tells only its own changes.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May services on the internet send something to Nonlinear?
- Pick: No, at first. Nonlinear asks them
- Choice: Yes
- Because: News comes some minutes later that way, and nobody gets a way in.
- Question 2: May a message to another service carry words?
- Pick: Numbers and kinds only. Words for each service by itself, after I have seen an example
- Choice: Yes, everything
- Choice: Never words
- Because: Titles can say things that shouldn't leave this Mac.

### 9e/8

- For: The owner decides what a channel or a program is told, and sees an example before anything goes out.
- Done: The owner chooses between a program on this Mac and one on the internet.
- Done: "Tell a channel about this project" opens the page with that project filled in.
- Done: The example shows exactly what will be sent, and changes with "Send the words too".
- Done: "Send a test" says in words what came back.
- Done: One that has stopped says why, since when and how many wait, and offers "Go on" and "Skip what waits".
- Done: After saving, only the beginning of the address shows.
- Done: The page says how the other side can check that a message is really from here.
- Done: All other tests that the plan names for this task pass, too.

### 9e/9

- For: Whoever comes from another tracker brings their work along, and can take it back if it looks wrong.
- Done: Tables from Linear, Jira and GitHub are known by their first line, and for any other the owner says which column is what.
- Done: Tables with quotes, line breaks and 200,000 lines are read right.
- Done: A date that can mean two days is asked about.
- Done: Tables from Pivotal Tracker and GitLab and a board from Trello are known, too.
- Done: Looking at what would come changes nothing.
- Done: Finished work is counted and asked about, and `non next` never offers it.
- Done: A sub-issue ends up under its issue, whichever comes first.
- Done: All other tests that the plan names for this task pass, too.

### 9e/10

- For: The owner's data can leave Nonlinear completely, in a form that others can read.
- Done: The files have as many issues as the database, also archived ones and those in the trash.
- Done: No title can become a formula in a table.
- Done: A program that follows the text in `READ ME.txt` can build the same board from the files.
- Done: Each time is written with its zone.
- Done: Nobody finds a file that is only half written.
- Done: A full disk and a missing folder are said in words.
- Done: The folder that is kept up to date changes at most once an hour, and only files that Nonlinear made.
- Done: All other tests that the plan names for this task pass, too.

### 9e/10b

- For: A key or a password doesn't leave the Mac by accident.
- Done: What was blacked out is nowhere in the result, also not in a log.
- Done: A finding that the owner lets through counts for that place and that text only.
- Done: "Let all through" says first how many keys are among them.
- Done: If the check is switched off, the page says so.
- Done: The result has no finding when it is looked through again.
- Done: Pictures, films and PDF files are named as something that can't be looked through.
- Done: A text of 1 MB takes under a second.
- Done: All other tests that the plan names for this task pass, too.

### 9e/10c

- For: The owner gives somebody a whole project in one file that nobody else can open.
- Done: A copy comes out just as it went in.
- Done: Neither the file nor its name shows a word of what is in it.
- Done: What the owner was shown is what is in the file.
- Done: What was taken out is nowhere in it.
- Done: Whoever opens it gets issues and pages of their own, and nothing stays tied.
- Done: Opening the same copy twice asks first.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May the package `age` lock the copies that you send? What we have can't do it with words that one says on the phone.
- Pick: Yes, once it was tried against another program of the same format
- Choice: No, only open copies
- Because: Its makers call it a beta for testing as long as it is below 1.0, and as far as we found nobody from outside has examined it. The format itself has been in use for years.

### 9e/10d

- For: Somebody else can use what the owner has set up, such as a view or an automation.
- Done: Each kind of thing says whether it can go into a file.
- Done: Written and read again, it is the same.
- Done: Nothing private is in the file.
- Done: An agent arrives without an account, a key or rights.
- Done: An automation arrives switched off.
- Done: Everything is shown first, and nothing is ticked.
- Done: What isn't there on the other side is asked about.
- Done: All other tests that the plan names for this task pass, too.

### 9e/10e

- For: The owner's calendar shows cycles and due days and keeps up with them.
- Done: A calendar program always gets the present state.
- Done: It gets only what was ticked, and only of the ticked teams.
- Done: The secret word in the address opens this list and nothing else.
- Done: After it was ended, the address answers as if it had never been there.
- Done: The secret word is in no log and no history.
- Done: If nothing is new, the answer is short.

### 9e/11

- For: Something seen on a web page becomes an issue with two presses.
- Done: A link for a new issue can fill in only the known fields, and any other address does nothing.
- Done: A team or label that isn't there is left out and named, and the rest is filled in.
- Done: An issue, a template and a project each have a command that copies such a link.
- Done: The bookmark can belong to one project.
- Done: If an issue about this page is there already, it stands on top with "Open it".
- Done: The address of the page is shown whole.
- Done: The window never presses anything itself, and takes no key that was meant for the page before.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: How do you get the browser button?
- Pick: A bookmark, and an extension that I load by hand
- Choice: From the Chrome Web Store
- Because: Both cost nothing. The store asks a fee once.

### 9e/12

- For: Whoever has the code open sees the issue that belongs to it.
- Done: The issue is found by the claim in this worktree, and else by the name of the branch.
- Done: A branch whose name looks like a command is only a name.
- Done: Without Nonlinear the editor says one quiet line and tries again after a minute.
- Done: One command copies `Fixes TST-12`.
- Done: The path of `non` can't come from the settings of a folder.
- Done: The panel shows title, state, "Done means", the last handoff and open questions, and marks text from outside.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Do the extensions go into a public store under the name Nonlinear?
- Pick: Not before somebody has checked the name
- Choice: Yes
- Because: Two companies already sell AI software under that name.

### 9e/13

- For: A team that worked in Jira, Asana or Shortcut goes on in Nonlinear where it was.
- Done: Everything arrives, also over many pages and after a break in between.
- Done: Jira's texts become ordinary text, and what gets lost by that is listed.
- Done: An epic becomes a project.
- Done: What blocks what is the right way round.
- Done: People arrive as names and get no account.
- Done: Sub-issues stand below their issue.
- Done: The owner has brought in one small real project, if they have an account there.
- Done: All other tests that the plan names for this task pass, too.

### 9e/13b

- For: The owner works in Nonlinear while a client goes on with their own tracker.
- Done: A change on one side goes to the other once, and nothing comes back as new.
- Done: It is off at first, and nothing goes out.
- Done: A claim here shows there only if that is ticked.
- Done: If somebody there takes an issue that an agent has here, both are told and nobody loses it.
- Done: Both numbers are kept.
- Done: Switched off, both sides stay as they are.
- Done: A change that the other side refuses stays here, with a sentence.
- Done: All other tests that the plan names for this task pass, too.

### 9e/15

- For: The services that the owner really uses are one press away, and none can do more than it needs.
- Done: Each service is only called at its own addresses.
- Done: What the service allows per minute is kept, also after a sleep.
- Done: A key that stopped working is said once, and nothing else suffers.
- Done: What the service sends is marked as text from outside.
- Done: The same thing sent twice makes one link.
- Done: An issue that is closed as a duplicate hands its links from outside to the one that stays, and a note back goes out when that one is done.
- Done: Switched off, it is silent at once, and its key is gone from the Keychain.
- Done: The owner has said yes to the page of each service before it was built.
- Question 1: Which services are connected by name, and which one first?
- Pick: Slack or Discord, if I use one of them
- Choice: None for now
- Choice: Others, which I will name
- Because: Only one with an account can be tried. GitHub is there already by then.

### 9e/15b

- For: A program outside of this Mac can reach Nonlinear, if the owner opens that door and as far as they open it.
- Done: The door is off at first, and then nothing listens.
- Done: What isn't ticked answers as if it weren't there.
- Done: The window, agents' keys and phones can never come in through it.
- Done: Each key counts for this door alone.
- Done: A message from a service counts only with its signature, and is marked as from outside.
- Done: Wrong keys are slowed down and counted.
- Done: An address without encryption or with an expired certificate is refused, unless the owner says "Open it anyway".
- Done: All other tests that the plan names for this task pass, too.

### 9e/15c

- For: Whoever works with a GitHub inside a company has everything that others have with the public one.
- Done: A question about a repository goes to its own GitHub and to no other.
- Done: A GitHub that nobody added is never asked.
- Done: Each has its own allowance.
- Done: A person with the same name on another GitHub counts as somebody else.
- Done: What an old version doesn't know shows as "Not known".
- Done: Links and branches lead to the right one.
- Done: If nobody is signed in there, the page has the line for the Terminal.
- Done: All other tests that the plan names for this task pass, too.

### 9e/16

- For: Doors for other programs are attacked before anybody relies on them.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The seven points of "It works when" are shown, with numbers.
- Done: `docs/linear-parity.md` says for each row whether it was tried.

### 9f/1

- For: The owner has seen the pages on who can get in before they are built.
- Done: The plan is read against the code, and its names are right.
- Done: "Who can get in" and the log are drawn, light and dark, with one of each kind of way in.
- Done: The owner has said yes to the drawings.

### 9f/2

- For: Whatever can get into Nonlinear is in one list, and a change to the history doesn't go unseen.
- Done: Every kind of key is in the list.
- Done: Closing one works at once, and also after an old backup was put back.
- Done: Every change of a right or a setting is in the log.
- Done: Each line says by which way it came.
- Done: A new way in is told everywhere but where it was made.
- Done: No key, address or text of an issue is in the log.
- Done: Those who were turned away are counted by the hour.
- Done: All other tests that the plan names for this task pass, too.

### 9f/3

- For: What is over gets out of the way without getting lost, and an agent sees only what it needs.
- Done: The shared “For” picker is used for limits on which teams agents may read.
- Done: Before a team is put away, the owner is asked about its open issues.
- Done: A running claim ends with a handoff, after a yes.
- Done: Nothing in the team changes afterwards, and `non` says why.
- Done: Its issues can still be opened and found, and `non next` leaves them out.
- Done: Bringing it back restores everything as it was.
- Done: A project that another team still uses goes on.
- Done: At first an agent reads every team, as now, and one that is set to its own teams gets no word of the others.

### 9f/4

- For: The owner sees who is in, and throws everybody else out with one press.
- Done: Each way in says what it is, when it was last used, and has "Close".
- Done: The window that the owner is using has no such button.
- Done: "Close everything but this window" says first how many that is.
- Done: 10,000 lines of the log scroll without a stutter and can be sorted out by who and by when.
- Done: A line says in words what was before and what is now.
- Done: A key that nobody has used for long says so.
- Done: If the log was changed from outside, the page says since when and what to do.
- Done: All other tests that the plan names for this task pass, too.

### 9f/5

- For: Before anybody else gets in, it is written down what a person on the board could do to it.
- Done: Each attack has a line: what somebody wants, what stops them, what stays possible, and the test that shows it.
- Done: An agent of another model family has read it and named what is missing.
- Done: Each point that it named is answered in the file.
- Question 1: Is sharing with other people built now?
- Pick: First for people who each have a Nonlinear, once the phone, pages and chats are in use
- Choice: Also for people without one
- Choice: Not yet
- Because: Built without anybody who needs it, nobody would try it.

### 9f/6

- For: Each person can do what the owner gave them, and nothing more.
- Done: The shared “For” picker is used for team membership and inherited rights.
- Done: Each action was tried in each role, and allowed or refused as the plan's table says.
- Done: Only the owner accepts what needs the owner, unless they passed that one check on.
- Done: A question that was passed on is answered in the name of whoever answered it.
- Done: A person can't take an agent's name, nor an agent a person's.
- Done: Another name changes nothing in the history.
- Done: A right that the owner takes away is gone at once.
- Done: Somebody who is suspended can do nothing at all, and what they wrote keeps their name.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Outside of rooms, do your agents do what other people ask?
- Pick: No, at first. For agents it is information
- Choice: Yes
- Because: You can switch it on for one person, one share or everywhere.

### 9f/6b

- For: What is shared goes out once for all who may see it, and never a word to those who may not.
- Done: A change is sealed and kept once, however many people read it.
- Done: A busy day with many people stays within the numbers that the plan's table gives.
- Done: Each shared thing has a log of its own, and none has a word that somebody in it may not see.
- Done: Whoever was taken out can't open anything that comes later.
- Done: Whoever comes in "from now on" can't open what was before.
- Done: A piece that isn't signed by the owner's Nonlinear counts for nothing.
- Done: Whoever was away for a week has the same as those who were there.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7

- For: The owner can have a team that nobody else knows of.
- Done: What goes to a person has no word of a team that they don't see.
- Done: Changes sent one after the other give each role the same as a fresh copy.
- Done: If somebody is taken out of a team, its words leave their phone at the next contact.
- Done: Making a team private reaches everything of it that was open before.
- Done: No notice and no number says anything of a private team.
- Done: A guest in a team sees nothing of the teams above it.
- Done: Putting a team under another one asks about everything that doesn't fit.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7b

- For: The owner shares exactly one thing, and nothing comes along unseen.
- Done: The shared “For” picker is used for shares with teams of agents and people.
- Done: Guides to changes and reports offer "Can read" and "Can comment" only. Neither allows suggestions.
- Done: Each kind of thing brings along only what the plan's table names.
- Done: What belongs to it and isn't shared shows as a number without a title.
- Done: An agent shows as "an agent of" its owner.
- Done: A page that is made or moved inside a shared one doesn't go out by itself.
- Done: A shared project never names a private team.
- Done: An issue can be given to a person and taken back.
- Done: Each right lets somebody do what it says and no more.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7c

- For: The owner sees what would leave, and a secret typed later doesn't slip out either.
- Done: What the owner was shown is what goes out, and if it changed meanwhile, it is shown again.
- Done: What was let through is remembered for that place and that text only.
- Done: A later change without a finding goes out at once. One with a finding waits, and everything else goes on.
- Done: An answer in a chat goes out only when it is whole.
- Done: The inbox has one line for each thing with something held back, and never says the secret itself.
- Done: With "Wait for me" every later change waits, and one press lets all through.
- Done: With the check switched off the page says so all the time.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: You read something once and shared it. Do later changes go out by themselves?
- Pick: Yes, if the look-through finds nothing. What it finds waits for me
- Choice: No, each waits for my yes
- Because: Else you would press for every word.

### 9f/7d

- For: The owner gives a friend all of one project and a colleague only its board.
- Done: Project access uses the shared “For” picker for a team, counting both people and agents.
- Done: Giving somebody less of a project takes it out of what they get.
- Done: "Only me" counts more than any other setting.
- Done: If several settings speak about a thing, the nearest one counts.
- Done: A new thing goes where a rule says, and nowhere else.
- Done: Conversations go along only with their own tick.
- Done: A project's room comes along and can be left out.
- Done: What the page counts is exactly what goes out.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7e

- For: People talk with each other and with the agents in one place.
- Done: The shared “For” picker selects which agents join the room.
- Done: Somebody who comes in reads from now on or from the start, as was chosen.
- Done: If the owner's Mac sleeps, the room goes on.
- Done: A message shows within a second, and so does who is writing.
- Done: Whoever may only read can't send, also with a changed app.
- Done: Nobody can have the owner's name.
- Done: Only people allowed to speak in a room can talk to its agents and answer their questions by default.
- Done: Somebody else's agent can be named and hears it.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7f

- For: The owner isn't the only one who can keep work from standing still.
- Done: A question that was passed on is answered once.
- Done: A check that was passed on says who looked.
- Done: For a project both go to whomever the owner named for it.
- Done: Both can be taken back before the answer.
- Done: If somebody leaves, what was passed to them comes back.
- Done: Nobody can give an agent a right by such an answer.
- Done: "At it" shows only what that person has chosen to show.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7g

- For: What one person's agent has found out helps the agents of all who work on that project.
- Done: Facts of the shared project go along, and no others.
- Done: Rules go out only after the owner's yes.
- Done: The owner's agents get other people's facts marked as information.
- Done: They follow other people's rules only after the owner's yes to those very words.
- Done: If such a rule is changed, it is asked again and isn't followed until then.
- Done: The owner's own rules count more.
- Done: A fact that an agent learns there comes home as a suggestion.
- Done: When the sharing ends, nothing of it is in a brief.

### 9f/7h

- For: Everybody can say who they are, as much or as little as they like.
- Done: Every part of a profile can stay empty, and nothing reminds of it.
- Done: Pronouns are never filled in by Nonlinear.
- Done: A username is there only once.
- Done: With a new username, old mentions still lead to the person.
- Done: A status ends by itself at its time, or never.
- Done: A picture is made small, and nothing hidden stays in it.
- Done: "Take it from GitHub" takes only what is ticked.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7i

- For: Everybody decides for each part of their profile and work who can see it.
- Done: Who can see something is decided by one rule in one place.
- Done: The page of a thing and the page of a person say the same.
- Done: At first others see name, username and picture.
- Done: "Everybody I share with" follows by itself when somebody is added.
- Done: "People I pick" are exactly these, and nobody comes in by a rule later.
- Done: "Everything" never means a repository or an agent.
- Done: A private repository goes along only with its own tick.
- Done: All other tests that the plan names for this task pass, too.

### 9f/7j

- For: Nobody can find out what somebody has kept to themselves.
- Done: What a person may not see isn't in what they are sent.
- Done: They can't tell either that something was left out.
- Done: Two people who may see the same get the same.
- Done: If somebody may see less, it is gone at the next contact.
- Done: A number counts only what this person can see.
- Done: Work by a hidden agent can't be told apart from others.
- Done: If the sharing ends, the profile goes on both sides.
- Done: All other tests that the plan names for this task pass, too.

### 9f/8

- For: Each person has a Nonlinear of their own on the same board.
- Done: Each has their own inbox, favorites, looks, drafts and "Notices at night".
- Done: What the owner reads on their phone stays unread for others.
- Done: Whoever is mentioned hears of it only if they may see the issue.
- Done: "While you were away" leaves out what one did oneself.
- Done: A look can be shared with a team.
- Done: After the upgrade everything that was there belongs to the owner.
- Done: Whoever works alone sees no difference on any screen.

### 9f/9

- For: Somebody gets in within a minute, and only the one who was meant.
- Done: An invitation works once, for a day or as it was set, and not after it was ended.
- Done: As a text it has all that it has as a picture, and says who invites to what.
- Done: Before the owner's yes the other side gets nothing, and both screens show the same digits.
- Done: An invitation by an admin waits for the owner's yes.
- Done: Before joining, a person reads that the owner sees everything here.
- Done: If both have a team with the same letters, the window says so and offers other ones.
- Done: An invitation for 25 people works 25 times and not once more.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: An admin invites somebody. Does that need your yes, too?
- Pick: Yes
- Choice: No
- Because: Each person who gets in can read what you wrote.

### 9f/10

- For: Somebody without a Mac or without Nonlinear works along in the browser.
- Done: On a phone they get the phone's screens, on a computer those of the window.
- Done: What a role doesn't allow has no button, and is refused if a changed app sends it.
- Done: "My issues" and the inbox are this person's own.
- Done: There is no page for keys, backups or other people's phones.
- Done: The page says on whose Mac the board is and when that was last awake.
- Done: An issue that they may no longer see closes with a sentence.
- Done: If somebody is suspended, what was kept in their browser is cleared.
- Done: All other tests that the plan names for this task pass, too.

### 9f/10b

- For: The owner works on somebody else's things from their own Nonlinear, and the two don't get mixed.
- Done: No word of theirs is in the owner's own data, search, brief or backup.
- Done: If the owner changes another person's page, only the owner's own part is in the backup.
- Done: The same number on both sides stays two things.
- Done: An address is shown before it is called.
- Done: Data that is too big or makes no sense changes nothing.
- Done: What the owner wrote while the other Mac slept waits, and arrives once.
- Done: A change that was refused says why and keeps the words.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May your agents read what others share with you?
- Pick: No, until I turn it on for one thing
- Choice: Yes
- Because: What they read goes to their company, as everything that they read.

### 9f/10c

- For: What others share looks as if it were one's own, and it is always clear whose it is.
- Done: Whoever takes an invitation sees from whom it is, compares six digits and waits for the other's yes.
- Done: Shared things stand by person, each with what one may do and how old it is.
- Done: The same head stands over each open thing and says whose it is.
- Done: What the right doesn't allow has no button.
- Done: A project looks as it does at home, with its own statuses and views.
- Done: A change says whether it is waiting, done or refused, and why.
- Done: ⌘K finds shared things under a title of their own.
- Done: All other tests that the plan names for this task pass, too.

### 9f/10d

- For: The owner hears when something shared needs them, and can ask for more.
- Done: An access request names the exact right, including keeping a copy. Eligible recipients can allow or refuse with a note. The requester can withdraw. Missing people or items close requests and hidden and missing targets give the same answer.
- Done: What names the owner or is given to them makes a line in their inbox.
- Done: No word of the other person's is kept in that line.
- Done: A hundred people who write make one line for each thing.
- Done: Issues that were given to the owner stand under "My issues".
- Done: When the sharing ends, its lines say so.
- Done: Asking for something never tells whether it exists.
- Done: Only whom the owner allowed can put something into their triage.
- Done: All other tests that the plan names for this task pass, too.

### 9f/10e

- For: Nobody is surprised by what is gone, or by what is still there.
- Done: If keeping a copy was allowed, the end offers to keep it as it is on that day.
- Done: If it wasn't, the copy goes.
- Done: If the other side is silent for 30 days, what was shared counts as ended.
- Done: If it comes back later, it changes nothing here.
- Done: Whoever leaves gives back the issues that they had.
- Done: Whether a copy may be kept is decided by whoever shares, and can't be changed here.

### 9f/10f

- For: The owner's phone shows shared things beside their own.
- Done: What comes from each person is kept apart and never mixed.
- Done: It can be left off the phone for one person.
- Done: A change that was made without internet arrives there once.
- Done: If both Macs sleep, the phone says for which one it waits.
- Done: When the sharing ends, it is gone from the phone at the next contact.
- Done: The owner's own work always goes first when room is short.
- Done: A notice says who and what kind, by the owner's own choice for notices.

### 9f/11

- For: The owner sees who is on which team and what they may do, and changes it with a tick.
- Done: Settings > People and sharing > Teams uses the shared “For” picker. Keep single members, everybody in a project, all agents of one AI and “Except…” as live choices.
- Done: Show “Used in 5 places” with a link to each. Before Add name the projects and permissions gained. Before Trash list all uses. Each remaining reference says “The team Reviewers is in the Trash” with “Choose again”. Grant nothing in its place.
- Done: Each right in the table of roles is a tick that counts at once.
- Done: Before a team becomes private, the page names who loses it and what goes with it.
- Done: A team is put under another one on one page, which asks about each thing that doesn't fit.
- Done: An issue can be handed to a person just as to an agent, and nobody who is paused is offered.
- Done: A press on a team's name opens its page, with what is pinned, its documents and its crew.
- Done: The owner has said yes to the drawings.

### 9f/11b

- For: Before anything is shared, the owner sees who gets what, and what stays behind.
- Done: The shared “For” picker is used for sharing with agents and people together.
- Done: If sharing with people is off, "Other people" is one quiet line that leads to it, and "Your agents" above it works as before.
- Done: With sharing on or off, "Only some…" and "Send to…" keep working above "Other people", including the access check and link to the latest page.
- Done: The window starts with "Can read" and no end date. It saves each right separately. Notes and replies follow the chosen right. Writing in a shared chat needs its own choice.
- Done: People and groups are found by typing.
- Done: It says before the press what goes along, what doesn't, and that nobody can call back what was read.
- Done: It says what the other person's agents could do with it.
- Done: The text can be read to its end before the first yes, and each blacked-out place says what kind of thing was there.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### 9f/11c

- For: The owner sees for each person what they get and what comes from them.
- Done: "People and sharing" in Settings has a line for each, with what they get and when they were last here.
- Done: Search and groups work with 25 and with 100 people.
- Done: A person's page says what the owner shares with them and what they share.
- Done: "Share everything with…" stands there and "Share this project with…" in each project, each person with a right of their own.
- Done: "Chats, too" is in sight and off.
- Done: Before "Save" a sentence and numbers say what will go out.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### 9f/11d

- For: A face in the window leads to who that is, what they work on, and how to reach them.
- Done: "You" shows a picture, a name, a username and a sentence, and each says who can see it.
- Done: The picture can be a file, a drawn face or the first letters.
- Done: "Take it from GitHub" shows what it would take, each with a tick.
- Done: What a person doesn't show leaves no title and no gap.
- Done: A small card opens at a face or a name, by mouse, by keyboard and on the phone.
- Done: An agent's page shows whose agent it is.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### 9f/11e

- For: The owner never has to wonder who can see something.
- Done: "Who can see this" is the first line of "Other people" in "Share…", the same at every kind of thing.
- Done: It names the people and their number before "Save".
- Done: Settings > People and sharing > Who can see what also says all that leaves this Mac, and the setup shows a part of it.
- Done: The organization is a choice only where there is one.
- Done: For a private repository it says that Nonlinear can't find out who may see it.
- Done: One list in Settings > People and sharing has everything that somebody else can see, and each line can be changed there.
- Done: "See it as …" shows exactly what that person gets.
- Done: All other tests that the plan names for this task pass, too.

### 9f/11f

- For: Whoever is new finds out who is there and who knows about what.
- Done: The list has only what everybody in the organization may see.
- Done: Search finds who knows about something.
- Done: Whoever has left isn't in it.
- Done: 5,000 people are there within a second.
- Done: It stands in Settings > People and sharing once there is more than one person.
- Done: It can be sorted by team and by project.
- Done: From a person's page one comes back to the same place in the list.
- Done: It works by keyboard, with VoiceOver and in the smallest window.

### 9f/11g

- For: Nobody needs help from somebody who knows computers to share something.
- Done: No step counts as done before it was really checked.
- Done: Each thing that is likely to go wrong is explained in plain words.
- Done: Inviting 25 people is one walk, and not 25.
- Done: If the digits differ, it ends on both sides.
- Done: It can be gone on with after a week.
- Done: Leaving also works without internet.
- Done: If an agent is asked for help, it gets no name, no address and no invitation.
- Done: Whoever was taken out reads in the same words what that means.

### 9f/12

- For: Sharing is attacked before a word of the owner's leaves this Mac.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Two real servers, with agents of both, shared one project through 200 changes and hard stops, and nothing was lost.

### 9f/13

- For: The owner shares something for real, and the first weeks show whether it holds.
- Done: One page says what changes when something is shared, what the attack found, and how to end it.
- Done: There is the same page for whoever is on the other side.
- Done: The owner has said yes to that page. Without it sharing stays switched off.
- Done: It was tried with a test copy and one real person first, then for a week with the real board.

### 9f/13c

- For: Two people think along in one conversation with a model.
- Done: Write alone allows neither action. WriteInChat on that chat allows queued messages, and only steers allows interruption or stopping. Revocation blocks both and cancels queued sends.
- Done: A guest's message waits in line, and a guest can't stop the answer, also with a changed app.
- Done: With the right for it they can, in this chat only.
- Done: That right is off, and a sentence beside it says what it does.
- Done: A company's rule about sharing an account shows only when that is picked and only where the account is at risk.
- Done: Each message says who wrote it, on both sides and to the model.
- Done: If two write at once, the messages stand in a row, and none is lost or sent twice.
- Done: The owner sees how much of their plan it used, and can end it at any time.
- Done: All other tests that the plan names for this task pass, too.

### 9f/13d

- For: A project goes to somebody else for good, with all that belongs to it.
- Done: Both sides see pending offers in the Inbox and project settings. Either can end one. The default is 14 days, a chosen time or Never is possible, and nothing moves before acceptance.
- Done: Both have to press, and until then nothing moves.
- Done: Everything goes along with its comments, files and versions, after it was looked through.
- Done: Everybody who has a share of the project hears where it is now, and joins there with one press.
- Done: The old side keeps the project archived, with where it went.
- Done: Its numbers still open the issues.
- Done: Stopped at 50 moments in between, the project has exactly one home each time.
- Done: Changes that were on their way arrive at the new home.
- Done: Whoever gives it away keeps the right that they chose.

### 9f/13e

- For: Somebody can work with the owner's key and never spend more than was agreed.
- Done: Nothing is lent before the owner's press in the app's own pane.
- Done: The key itself never leaves this Mac.
- Done: The other person's limit and the owner's both hold.
- Done: "No limit" really means none.
- Done: The page says whose agent used what.
- Done: The other person's words are in no log here.
- Done: "Stop" ends it within a second, also in the middle of an answer.
- Done: All other tests that the plan names for this task pass, too.

### 9f/13f

- For: Somebody's agent can use a tool that only the owner has, for just what the owner ticked.
- Done: The shared “For” picker is used for permission to use a shared tool.
- Done: Nothing is lent by itself.
- Done: Only the ticked actions are there.
- Done: "May I?" goes to the person whose sign-in it is.
- Done: The answer goes only to whoever asked.
- Done: The sign-in itself never leaves this Mac.
- Done: A tool that works on this Mac is lent only with a tick of its own.
- Done: Each use stands in the history on both sides.
- Done: All other tests that the plan names for this task pass, too.

### 9f/13b

- For: Two people's agents share the work on one project and never do the same thing twice.
- Done: The shared “For” picker is used for permission for another person’s agents to take issues.
- Done: If three agents in three places want the same issue 1,000 times, exactly one gets it each time.
- Done: While the owner's Mac sleeps, a claim is refused within 5 seconds, and none is made later.
- Done: Another person's agents get only issues of the one shared project.
- Done: The owner sees whose agent has what.
- Done: If either side takes its yes back, all these claims end with a handoff.
- Done: Nothing of the other person's own board comes along.
- Question 1: May the agents of somebody else take issues of a project that you share?
- Pick: Later, if both of us want it
- Choice: Yes
- Choice: Never
- Because: It lets another person's programs take part in your work.

### 9f/14

- For: In a company nobody has to remember one more password.
- Done: An answer from the sign-in service that is false in any way is refused.
- Done: The service's keys come only from its own address.
- Done: A mail address counts only if the service has checked it.
- Done: A second person with the address of somebody who left gets nothing of theirs.
- Done: If nobody was named who may come in, nobody comes in.
- Done: A sign-in makes somebody an admin only if the owner chose that.
- Done: Somebody who is there already is joined with their account only after the owner's yes.
- Done: All other tests that the plan names for this task pass, too.

### 9f/15

- For: Whoever leaves the company is out of Nonlinear, too, without anybody thinking of it.
- Done: Whoever is new gets the role and the teams that the owner set, and the owner gets a line.
- Done: A private team is among them only after a second look.
- Done: Name and picture come from the company once and aren't written over again.
- Done: Every hour while the Mac is awake it is checked whether each person may still come in.
- Done: A clear no pauses a person within that hour and says why.
- Done: If no answer comes, a person is paused only after three days, or as it was set, and nothing is cleared.
- Done: The next good answer lets them go on with all that they had.
- Done: All other tests that the plan names for this task pass, too.

### 9f/16

- For: A big group doesn't have to keep its accounts by hand, if there ever is such a group here.
- Done: The owner knows a group that can't do without it. Else this is closed.
- Done: Its first step is a design of its own, with the attacks first.
- Done: The owner has said yes to that design before any code.
- Question 1: Are accounts that a company's system makes by itself (SCIM) built?
- Pick: No, unless a group can't do without it
- Choice: Yes
- Because: It needs a way in with readable text.

### 9f/17

- For: The door through a company's sign-in is attacked before the owner opens it.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: One of the attacks comes from the company's own service, and one from an account that was taken over.
- Done: The owner has said yes to one page about it, and one real group has used it for a week.

### 9g/1

- For: It is known from a trial how several people can write in one page without losing a word.
- Done: Every question of the plan's table has an answer that was seen.
- Done: It is known whether a page comes back byte for byte after several wrote in it.
- Done: It is known how long writing down and sealing take on the slowest Mac and an iPhone.
- Done: Where something doesn't work, the plan has the other way in its place.

### 9g/2

- For: Whoever has the same thing open sees at once what the others do.
- Done: What one person does shows at all others within half a second.
- Done: Many people together still send only a few messages a second.
- Done: A changed app can't use up the day's allowance.
- Done: Nobody hears what happens in another page.
- Done: If nobody else is there, nothing goes out.
- Done: What is pasted is looked through for secrets before it goes.
- Done: What was sent is saved on one's own Mac first.
- Done: All other tests that the plan names for this task pass, too.

### 9g/3

- For: Two people write in one paragraph, and every word of both is there.
- Done: Three people write for ten minutes, and all have the same text with every word in it.
- Done: What nobody touched stays exactly as it was.
- Done: An agent's change waits for the piece in which somebody's cursor stands.
- Done: ⌘Z takes back only one's own step.
- Done: If the line is gone for a minute and both write in the same paragraph, both texts are there.
- Done: If the owner's Mac sleeps meanwhile, every word is in the page once when it wakes.
- Done: After a hard stop at any moment nothing is lost that somebody else has seen.
- Done: All other tests that the plan names for this task pass, too.

### 9g/4

- For: Two hands on one canvas or board don't pull things away from each other.
- Done: A stroke shows while it is drawn, and counts as one change.
- Done: If two move the same thing, the later one counts, and one press brings the other back.
- Done: In whatever order the changes arrive, everybody ends with the same picture.
- Done: What somebody holds has a frame in their color, and their name in words.
- Done: If somebody takes away what another is holding, it stays, and both are told.
- Done: ⌘Z takes back only one's own step.
- Done: After the owner's Mac has slept through 300 changes, all have the same canvas.
- Done: All other tests that the plan names for this task pass, too.

### 9g/5

- For: It feels like being in the same room, and whoever comes later sees what they missed.
- Done: Faces at the top show who is here, folded from the fourth on, and VoiceOver says their names.
- Done: A cursor shows its name for 2 seconds after it moved.
- Done: A press on a face goes there, and "Follow" ends with one's own first move.
- Done: If somebody isn't connected, the page says so and keeps what one writes.
- Done: "Since you were last here" marks what is new, in color and in words.
- Done: "Where I am in a page or a canvas" can be switched off.
- Done: The colors can be read in every theme.
- Done: All other tests that the plan names for this task pass, too.

### 9g/6

- For: Working at the same time is attacked and used by two real people before it is switched on.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Two real servers changed one page through hard stops, and every word is there once.
- Done: The owner has said yes, and has spent an hour with real people in one page and one canvas.

### 9h/1

- For: The owner has seen the rest of what Linear offers in Nonlinear's own look before it is built.
- Done: Each task is read against the code and the newest plan of its stage right before it is built.
- Done: The pages of its seven groups are drawn, each when its first task is near.
- Done: The owner has said yes or no to each group.

### 9h/2

- For: Agents choose the right label because they know what each is for.
- Done: Agents see each label with a sentence on what it is for and how many issues wear it.
- Done: A brief says what the labels of its issue mean.
- Done: An agent that names a new label is told which ones are close to it.
- Done: A team that allows no new labels answers with the list of those that are there.
- Done: A label that was retired stays on its issues and can't be put on new ones.
- Done: Retiring a label is undone with one press.
- Done: If two labels are joined, the sentence of the one that stays is kept.
- Done: Only the owner writes that sentence.

### 9h/3

- For: A list from a note becomes twenty issues in one go.
- Done: Bullets, numbers and boxes at the beginning of a line are taken off.
- Done: A line that is further in becomes a sub-issue of the one above.
- Done: A line that is ticked already is shown and not chosen.
- Done: A link in a line goes into the description.
- Done: All chosen lines are made or none, and one undo takes them back.
- Done: Those that are probably there already are named before anything is made.
- Done: Sub-issues take team, project and priority from their parent.
- Done: All other tests that the plan names for this task pass, too.

### 9h/4

- For: Words in a pull request say whether it finishes an issue, is a part of it or only belongs to it.
- Done: Each of the words gives its kind of link.
- Done: A word before a number counts more than the number alone.
- Done: If words contradict each other, the one that does the least counts.
- Done: One word can stand before several numbers.
- Done: A pull request that is only related shows on the issue and moves nothing.
- Done: When a part is merged, the issue stays with whoever has it.
- Done: What somebody chose by hand stays.
- Done: What a stranger writes in a pull request moves nothing.

### 9h/5

- For: The owner can ask for exactly the issues that they mean, however many conditions that takes.
- Done: A view from before shows the same issues as before.
- Done: Conditions can be joined by "all of these" and "any of these", one inside the other.
- Done: A group without conditions lets everything through.
- Done: A condition that can't be read is named, and everything shows.
- Done: Issues can be grouped by two things at once.
- Done: Groups stand in the owner's own order first.
- Done: A sub-issue lies under its issue if both are in the same group.
- Done: All other tests that the plan names for this task pass, too.

### 9h/6

- For: The board shows two things at once, such as who works on what and how far it is.
- Done: A board can have a row for each agent and a column for each status.
- Done: A card that is moved to another row and column changes both, and it is asked before somebody's claim ends.
- Done: T folds one group and ⌥T all, and the view remembers it.
- Done: Groups can be put in one's own order, by dragging and by keyboard.
- Done: A heading says "12, 5 of them parts".
- Done: A card says of which issue it is a part.
- Done: Conditions with "or" can be built by keyboard and are read out as one sentence.
- Done: 5,000 issues scroll with no frame over 32 ms.

### 9h/7

- For: The owner goes through twenty issues without opening one.
- Done: Space pressed once opens a look at the issue, and held down it closes when the key is let go.
- Done: The arrow keys go to the next issue meanwhile.
- Done: It shows an open question first, then who has the issue, "Done means", the text and the last comment.
- Done: The keys for status, priority, labels and owner work on the issue that is shown.
- Done: Enter opens the issue, and Esc goes back to the same row.
- Done: "Look at it" also stands in the row's menu and in ⌘K.
- Done: It works for a project and for something that search found, too.
- Done: ⌥ with an arrow moves a card, and VoiceOver says where it is.

### 9h/8

- For: The owner sees what has been lying in review for a week.
- Done: A comment doesn't start the time anew.
- Done: Moving to another team with the same kind of status goes on counting.
- Done: Undoing a change of status gives the time back.
- Done: A second time in the same status is added to the first.
- Done: A status with a new name keeps the time.
- Done: A snoozed issue goes on counting.
- Done: The time is never less than nothing.
- Done: A list with these times opens in under 150 ms.

### 9h/9

- For: The owner gets back to what they were just doing, and sends with the key that they are used to.
- Done: ⌘K shows the last eight things that were open before anything is typed.
- Done: What is in the trash isn't among them.
- Done: "Send with" counts wherever something is sent, and each field says which key it is.
- Done: Enter on "Attach" attaches a file and sends nothing.
- Done: In "New issue" Enter goes from the title to the text.
- Done: Enter in the middle of a Japanese word sends nothing.
- Done: Words that are chosen in a description can be quoted in a comment.
- Done: All other tests that the plan names for this task pass, too.

### 9h/10

- For: The owner sees where else an issue is talked about.
- Done: Ten comments on one issue that name this one are one line with a number.
- Done: If the number is taken out of the text, the line is gone.
- Done: An issue's old number counts, too.
- Done: The brief leaves these lines out.
- Done: An agent sees only those from teams that it may see.
- Done: A text in the trash names nothing.
- Done: A mention from outside is marked and never ties two issues together.
- Done: All other tests that the plan names for this task pass, too.

### 9h/11

- For: A second team is set up in a minute.
- Done: Statuses, labels and what counts as proof come along.
- Done: Repositories, people and rights never do.
- Done: Rules and automations arrive switched off.
- Done: A template that comes along belongs to the new team.
- Done: The page says what was taken over and what wasn't.
- Done: The first team doesn't change.
- Done: One undo takes the new team away.

### 9h/12

- For: The owner thinks of an issue on the right day, and until then it goes on as before.
- Done: The issue stays in sight and is still offered to agents.
- Done: The reminder comes once, also after a sleep and a hard stop.
- Done: Until then the issue has a line that says when.
- Done: A finished issue still reminds, and says that it is finished.
- Done: One issue can have several reminders.
- Done: An agent hears its own reminder with its next command, and none is started for it.
- Done: A reminder that somebody set is seen only by them.
- Done: All other tests that the plan names for this task pass, too.

### 9h/13

- For: The owner hears when something new fits a view, such as an urgent bug.
- Done: The shared “For” picker is used for bells for changes made by chosen agents.
- Done: An issue that begins to fit is told once.
- Done: Finished issues are told only if that was asked for.
- Done: An issue that fits for less than a minute isn't told.
- Done: What the owner did themselves isn't told.
- Done: What the inbox says already isn't said twice.
- Done: Changing the filter doesn't tell all issues that fit now.
- Done: The bell at a view and its two lines on the page "Automations" are the same thing, wherever one of them is changed.
- Done: All other tests that the plan names for this task pass, too.

### 9h/14

- For: Somebody else can have the owner's look by pasting a line.
- Done: Copying and pasting gives the same look.
- Done: A text that is no look says so.
- Done: A look from a newer version is named as such.
- Done: An own font doesn't go along and is named.
- Done: Six colors with commas between them make a look, too.

### 9h/15

- For: The owner reacts with pictures of their own.
- Done: PNG, JPG and GIF files of up to 1 MB can become an emoji, and bigger ones after a press.
- Done: A file that isn't a picture is refused.
- Done: The pictures are in every backup.
- Done: One in the trash shows its name, and a new one may take that name.
- Done: A name that nobody here knows stays as it was written.
- Done: With less motion nothing moves.
- Done: An own emoji works as a reaction, in a text, and as the sign of a team, a project or a view.
- Done: Those from Linear are listed and fetched after a press.

### 9h/16

- For: Everybody who works on one aim can talk in one place, and what matters is read by all.
- Done: An initiative's room is made by its first message.
- Done: An announcement stays on top until each has read it.
- Done: Each agent hears it once, with its next command.
- Done: It goes only to the teams that were named.
- Done: It ends by itself or when it is taken down.
- Done: An agent that comes later hears one that still holds.
- Done: No agent can announce anything.

### 9h/17

- For: The owner reads five lines and not eighty messages.
- Done: A folded thread shows the answer that was picked.
- Done: A line that names no real message is left out.
- Done: If none is left, it says so and keeps nothing.
- Done: It says how far it goes and when it is out of date.
- Done: The model that writes it has no tools and takes the talk for somebody's words, not for orders.
- Done: A line that rests on text from outside is marked as from outside.
- Done: If it is made by itself, then once and when somebody opens the room.
- Done: All other tests that the plan names for this task pass, too.

### 9h/18

- For: The owner puts a finger on one sentence of an issue.
- Done: N on chosen words writes a comment on them.
- Done: Whoever has the issue hears of it with their next command.
- Done: The comment goes along when the words move.
- Done: If the words are gone, it shows the old ones.
- Done: It has one line in the issue's activity.
- Done: Nothing of it is in the text itself.
- Done: Settled comments fold away.
- Done: All other tests that the plan names for this task pass, too.

### 9h/19

- For: An issue goes into the program that the owner likes to work with, by one press.
- Done: The text fits into the link of every program.
- Done: Quotes, line breaks and emoji arrive as they are.
- Done: A title that sounds like an order isn't put into the text.
- Done: Copying an issue claims nothing.
- Done: One menu "Open in…" is the same at an issue, a folder and a file, with "Copy for an agent" at its end, and the last one used has a key.
- Done: A program that isn't there says so.
- Done: No page can bring in an address of its own.
- Done: All other tests that the plan names for this task pass, too.

### 9h/20

- For: The owner writes down their next thought without waiting for the answer.
- Done: Messages that wait are sent one at a time, in their order.
- Done: After a stop, a used-up plan or a crash none is sent by itself.
- Done: None is sent twice.
- Done: One that waits can be changed, moved, taken out or sent now.
- Done: A long one is never cut.
- Done: "Now" says when the model will hear it.

### 9h/21

- For: The owner looks after a chat that works while they are away from the Mac.
- Done: A chat that works or waits comes to the phone with its newest messages.
- Done: If that wasn't chosen, the phone says only that somebody waits.
- Done: A key in a command is blacked out before it leaves the Mac.
- Done: A message from yesterday says so and isn't taken as new.
- Done: While the Mac sleeps the phone says so, and the message goes later.
- Done: A phone that may only answer can read a chat and not write in it.
- Done: A guest's message never breaks into an answer.
- Done: Only a phone with the level "Also allow and start agents" can start a chat.

### 9h/22

- For: Tests that need a key or a database run for agents, and nobody has to paste a key into a chat.
- Done: At first Nonlinear only names the files that git leaves out.
- Done: Only ticked files are copied into a new worktree.
- Done: A value that is kept here is in no table, file, backup or log.
- Done: Only the command that was named gets it.
- Done: The name of a paid AI key is refused.
- Done: The value is there for the tests that an issue's proof runs, too.
- Done: If a command prints the value, the output that is kept has it blacked out.
- Done: All other tests that the plan names for this task pass, too.

### 9h/23

- For: Whoever signs their commits finds the agents' commits signed as well, or knows why not.
- Done: "As git has it" changes nothing.
- Done: If a key asks something that nobody answers, it ends after 20 seconds and says so.
- Done: A goal says before it starts if commits can't be signed.
- Done: "Always" and "Never" count for this worktree only.
- Done: If a repository demands signatures, that is named where the pull request's state stands.

### 9h/24

- For: The owner sees with their own eyes that something works, without starting it.
- Done: “Looks right to me” and “Something is odd…” add an issue comment naming the version shown. Tell the agent now if working, otherwise at the beginning of its next turn. The little “i” explains that neither reply approves the work.
- Done: A picture belongs to a line of "Done means" and to a commit.
- Done: Pictures and films are attachments of the issue.
- Done: A newer commit makes them old, and the page says so.
- Done: A film counts as well as a picture.
- Done: The agent can open only the app from its own worktree.
- Done: Starting the app asks, as any command does.
- Done: A picture is never taken for the owner's yes.

### 9h/25

- For: The owner asks "where is that decided?" and gets the place in the code.
- Done: Only repositories of the chat's project are read.
- Done: The model gets at most 400 lines at a time.
- Done: Every file that an answer names is a link to the line.
- Done: A file that doesn't exist is marked.
- Done: "When did this come in" names the pull request and the issue.
- Done: Code by strangers is marked as text from outside.
- Done: Private code goes only to accounts that the owner allowed for it.
- Done: Nothing can be changed by a question.

### 9h/26

- For: What worked once in a chat can be done again by any agent.
- Done: "Keep this as a skill…" asks the chat's own model once and says first what it costs.
- Done: The draft can be read whole and changed.
- Done: It is looked through for keys, commands and paths of this Mac.
- Done: It is kept only by the owner's press, for everything, a team, a project or a job.
- Done: / in a text field offers it.
- Done: The chat stays as it was.
- Done: Nothing proposes this by itself.

### 9h/27

- For: An issue that has grown too big becomes a project without anybody losing their work.
- Done: Its sub-issues keep their status, their claims and their proof.
- Done: Their own sub-issues keep their parent.
- Done: The first issue stays and says what became of it.
- Done: A sub-issue that is in another project is named and asked about.
- Done: Whoever followed the issue follows the project.
- Done: It is done whole or not at all, and one undo takes it back.
- Done: An agent can only suggest it.

### 9h/28

- For: The owner decides how much Nonlinear does by itself with what it suggests.
- Done: Each kind of suggestion can be shown, done or hidden.
- Done: It does one by itself only if there are five like it and four of the five agree.
- Done: It never does that for something from outside.
- Done: It says that it was done by itself, and why.
- Done: The owner's own rules go first.
- Done: What somebody chose meanwhile stays.
- Done: Hidden ones aren't worked out at all.
- Done: If one was taken ten times, a rule is offered.

### 9h/29

- For: What nobody will ever do again leaves the board, and nobody is surprised by it.
- Done: A quiet issue stays if something still depends on it.
- Done: A week before it closes any, the owner gets the list with "Keep these".
- Done: One that was opened again isn't closed again for as long.
- Done: An issue that needs proof never finishes without it.
- Done: Accepting an issue with open sub-issues asks and names them.
- Done: A sub-issue that was closed with its issue says so.
- Done: Each choice does only what it says.
- Done: One undo opens all of them again.

### 9h/30

- For: The owner knows what an automation has done, and not only that it ran.
- Done: Each run says what it changed and whom it told.
- Done: What a model says about itself doesn't count as done.
- Done: Each run names the model that was used.
- Done: A run that failed can go on or be started once more.

### 9h/31

- For: A pull request that nobody needs any more doesn't stay open.
- Done: Canceling an issue asks in one line whether to close its pull request, too.
- Done: It stays open, with the reason, if another issue needs it or somebody else wrote it.
- Done: If there is a newer commit than the one shown, it is asked again.
- Done: The branch and the worktree stay.
- Done: Finishing an issue closes no pull request.
- Done: Opening the issue again offers to open the pull request again.
- Done: If a goal works on the issue, its agent ends as with "Stop".

### 9h/32

- For: The owner sees what is really different in a change, and what only moved.
- Done: A block that only moved is one line.
- Done: A new name in forty places is said once.
- Done: Code that was only laid out anew is quiet.
- Done: Nothing that changed is ever left out, tried with 10,000 random changes.
- Done: A language that it doesn't know, and a file over 1 MB, are compared line by line and say so.
- Done: One switch goes between "By meaning" and "By line".
- Done: It can show only what is new since the owner last looked.
- Done: All other tests that the plan names for this task pass, too.

### 9h/33

- For: The owner types "what waits for me since last week" and gets the list.
- Done: The answer is made of ordinary conditions that can be changed.
- Done: A status, label or person that doesn't exist is named and left out.
- Done: It adds to the conditions that are there.
- Done: The model gets only names, and no issue.
- Done: Without a model this isn't offered.
- Done: An answer in the chat has a button that opens the list.

### 9h/34

- For: What was said in a film can be read, searched and given to an agent.
- Done: Nothing leaves the Mac for it.
- Done: No language is fetched from the internet without a press.
- Done: The words stand under the film with their times, and a press goes to that moment.
- Done: A word that somebody mended stays mended.
- Done: A time such as 0:23 in a comment is a link.
- Done: Search finds the words.
- Done: The brief has each still picture with what was said there.
- Done: All other tests that the plan names for this task pass, too.

### 9h/35

- For: The owner's old notes come along, with their pictures and links.
- Done: Folders become pages inside pages, as deep as they are.
- Done: Pictures and files come along.
- Done: Links between the files lead to the new pages.
- Done: Boxes, columns and tables come along.
- Done: What didn't come is listed by page.
- Done: No other person and no agent sees the pages until the owner says otherwise.
- Done: Looking first changes nothing, a second time adds only what is new, and all of it can be taken back.
- Done: All other tests that the plan names for this task pass, too.

### 9h/36

- For: A project can be followed and asked about where people talk already.
- Done: A channel is tied to a project by hand, or made for each new one if that is on.
- Done: If the project gets a new name, it is offered for the channel.
- Done: A chosen reaction makes one request out of a message, and never an issue by itself.
- Done: Only people whom the owner trusts get answers there.
- Done: Whoever asked for something hears once when it is done.
- Done: In a channel shared with another company it answers nobody.
- Done: No message starts, claims or finishes anything.
- Done: All other tests that the plan names for this task pass, too.

### 9h/37

- For: In a company nobody has to hand out keys for AI apps.
- Done: A sign-in that is false in any way is refused.
- Done: A person is known by their number at the company, and never by an address.
- Done: An app gets no more rights than the person has here.
- Done: Whoever was suspended is out at once, with their apps.
- Done: It is off at first.

### 9h/38

- For: It is shown, not only claimed, that whoever leaves Linear misses nothing.
- Done: With 5,000 issues and 6 agents that write all day every list stays quick, and the inbox gets one line for one thing.
- Done: After 200 hard stops no reminder, message or import is lost or done twice.
- Done: A fresh agent has tried to move something from outside, and what it found is mended or written down.
- Done: The owner has used these things without a manual, and each place where they stopped is written down.
- Done: The rows for this in `docs/linear-parity.md` say what is done.

### 9i/1

- For: The plan for what other apps do well fits the code of the day, and its screens are drawn.
- Done: Each task is read against the code and the newest plan of its stage right before it is built.
- Done: The page of the app that does something best was read once more for it.
- Done: Every screen that the plan names in its six groups is drawn, light and dark, in both window sizes.

### 9i/2

- For: Whatever an agent does to the files of a folder, what was there before is kept.
- Done: The trial with full disks, two chats at once and big repositories is repeated, and its results are written down.
- Done: The files of a folder are kept before each turn of a chat, also those that git leaves out.
- Done: A turn in which nothing changed adds less than a second, at 50,000 files.
- Done: Nothing in the folder itself is changed by it, and only the owner's account can read what is kept.
- Done: A file that is too big or can't be read is named as left out.
- Done: Each turn in a chat says how many files it changed, and shows each as it was and as it is.
- Done: Going back to a backup keeps every state, and no agent has a way to reach one.
- Done: All other tests that the plan names for this task pass, too.

### 9i/3

- For: The owner puts a folder back as it was before an agent worked in it, and can take that back.
- Done: Before the press a list shows what would change, and what stands apart because somebody else changed it.
- Done: A file that was written meanwhile is left as it is and named.
- Done: What is moved aside is still there afterwards, and nothing is written over a file that is there.
- Done: Going back is taken back by the same step.
- Done: Commits that were made since stay, and the page says so.
- Done: After a hard stop at any file each file is whole, and the next start says how far it came.
- Done: No agent can go back.
- Done: All other tests that the plan names for this task pass, too.

### 9i/4

- For: The owner goes on from an earlier message, as if what came after had not been said.
- Done: It is written down for each AI program whether it can go on from an earlier message of its own.
- Done: Each message of the owner's has "Go back to here", for the files, the talk or both.
- Done: "Only the talk" changes no file.
- Done: The old chat stays whole and says where somebody went back.
- Done: If the agent is at work, its turn is stopped first, after a question.
- Done: A chat that only talks offers only the talk.
- Done: It works by keyboard and with VoiceOver, and on the phone it can be read.
- Done: All other tests that the plan names for this task pass, too.

### 9i/5

- For: Even an agent that may do everything is stopped once before it removes a lot.
- Done: “Ask for another way” means No with a reason. Keep the command refused, send “Do it another way:” with the owner’s words and ask anew about any replacement.
- Done: It is written down for each AI program whether one command can still be held when nothing else asks.
- Done: Each usual way to remove files is known, also hidden behind other commands.
- Done: Inside of an agent's own worktree it stays quiet.
- Done: The question names what would go, and whether it can be made again.
- Done: Where a script gets around it, the page says so.
- Done: Switched off, it asks nothing and leaves one line in the history.
- Done: A fresh agent has attacked it, and what it found is mended or written down.
- Done: All other tests that the plan names for this task pass, too.

### 9i/6

- For: A key never leaves the Mac in a pull request by mistake, and there is one look for keys that all other places use.
- Done: Each form of key on the list is found, in added lines only.
- Done: A find names the file and the line, and never the key itself.
- Done: Check sums, commit numbers and sample keys of tests are no find.
- Done: "Not a key" holds for exactly these letters, at every place that looks.
- Done: When Nonlinear itself pushes, a find stops it and says so.
- Done: An agent that pushes by itself is told right after.
- Done: The page says that it knows only the forms on its list.
- Done: All other tests that the plan names for this task pass, too.

### 9i/6d

- For: The owner can see whose work a limit holds back.
- Done: Limits use the shared “For” picker and show where the effective limit comes from, also after a change of team, an exception or Reset.
- Done: The window, non and the orchestrator agree, and no choice raises an account or key ceiling.

### 9i/7

- For: The owner sees when a chat is about to forget its beginning, and what a long one costs.
- Done: Settings > Chats and memory sets the reminder at 80% by default. Saved turn and run totals match the program. Parts include only attributable input, reported output and a remainder. A helper or review counts exactly once.
- Done: It is written down what each AI program says about how full a conversation is, and where it says nothing the page says "Not known".
- Done: A small mark beside the text field says how full the chat is in words. The default reminder says “This chat is 80% full” with “Refresh context” beside it.
- Done: A press on it shows what fills it, with what Nonlinear itself added as a line of its own.
- Done: When the program has shortened the chat, a line in it says so.
- Done: “Refresh context now” continues in the same chat with a handoff whose lines each name a message.
- Done: Before a message goes into a long chat that was quiet for long, it says what reading it again uses.
- Done: If another model answers than the one that was picked, the answer says so.
- Done: All other tests that the plan names for this task pass, too.

### 9i/7b

- For: The owner can see what used tokens on this Mac and decide what to change.
- Done: The shared “For” picker is used for token use settings that support a choice of agents.
- Done: Tokens and At API prices match Usage and stats for the same scope and days, including source shares, bars, per-issue and per-setting numbers. Unpriced sources keep their token counts and stay out of dollar amounts and shares. Key charges stay separate. A link opens Usage and stats.
- Done: Token use stands under Agents in Settings. It explains tokens, says "about" for parts, "Counted since …" on day one and "Not known" for gaps. Seven days of bars, counts and shares run largest first, with Thinking and answers for Effort.
- Done: “Read again after a wait” counts cache rewrites after the reported lifetime for each chat or helper, without adding them to totals again. Missing figures say “Not reported”.
- Done: The suggestion to let the main chat run builds and tests appears only with evidence from this Mac. It shows the wait count, tokens and share for the selection and changes nothing by itself.
- Done: Tokens per finished issue appear from the tenth finished issue in the selected scope and period.
- Done: The eight controls share values with their original pages and show approximate use, a tradeoff and a link. The largest appear first, with changes visible and the rest reachable by keyboard through "Show N more" and "Show fewer".
- Done: “When a conversation gets long” matches Chats and memory. Only supported settings appear or change at each scope. Reviews appear only for all chats, a team or a project. Reset clears just this override. Undo restores the previous choice or absence there. "Apply to all…" previews the changes.
- Done: Use less, Balanced and Best results change only effort, helpers including Ultracode, review count, the long conversation reminder, room context and initial tool descriptions. Use less lowers effort one step. Balanced restores defaults. A manual change shows Custom.
- Done: The preview lists every old and new value, five changes from Balanced to Use less. Cancel changes nothing and Undo restores everything, including overrides. Permissions, memory, rule files and models stay untouched.
- Done: At most three suggestions use only this Mac’s numbers and can be dismissed permanently. No model suggestions, automatic changes, scores or savings forecasts. A limit offers Use less once. Formatting, full answers and access to omitted text are preserved.
- Done: The same ten jobs run in the original program and through Nonlinear with Use less and Best results. Each run records tokens, completion and tries for comparison with the original runs.

### 9i/7c

- For: The owner can keep working in one chat when the conversation gets long.
- Done: “Chats and memory” and “Token use” share one setting for all chats, an AI, a project or a chat. It starts at “Remind me” at 80% full. “Refresh context automatically” and “Do nothing” are available where supported.
- Done: The automatic choice says “You stay in the same chat. The agent continues from a handoff.” The i beside “handoff” explains it.
- Done: The owner can enter a percentage or tokens, choose the first crossing or one after N shortenings and ask to see the handoff first. Missing readings are never guessed.
- Done: A refresh can be skipped and waits for the answer, commands and questions to finish. A crossing triggers at most one handoff.
- Done: The same agent quotes the owner exactly and records the aim, decisions, progress, failed attempts and next step. Nonlinear adds the working details and last messages separately. A failed or incomplete handoff leaves the chat as it was and says so once.
- Done: The new session keeps the chat, tab, model, drafts, files, canvas selection, claims, permissions and expiry. Earlier messages remain searchable and readable by the agent.
- Done: The handoff opens beside the chat. Edits travel with the next message. Resuming the old conversation when available keeps the newer part in a separate chat.
- Done: All six tests named in the plan pass.

### 9i/8

- For: The owner answers one sentence of a long answer, and sees a drawing as a drawing.
- Done: A marked sentence, block of code or table row in an answer has "Answer this".
- Done: Several can be collected, each with its own remark, and each can be taken out again.
- Done: The message shows the words as they were, also after the chat was shortened.
- Done: Words from outside stay marked as from outside.
- Done: A diagram in an answer is drawn, and a small page shows in a closed window that reaches no address.
- Done: Nothing in an answer loads from the internet.
- Done: All that a chat has shown is in one list, "Made in this chat".
- Done: All other tests that the plan names for this task pass, too.

### 9i/9

- For: An agent asks what isn't clear before it begins, and not after it has built the wrong thing.
- Done: It asks one question at a time, with its own pick first and why.
- Done: What the code answers isn't asked.
- Done: It stops when nothing is open, or after eight questions, and any of them can be skipped.
- Done: The answers become a draft at the issue, and nothing is written into the issue before the owner takes it.
- Done: Before it begins, it says what it will use.
- Done: While it asks, it can only look.
- Done: Each question can be answered on the phone.
- Done: All other tests that the plan names for this task pass, too.

### 9i/10

- For: Agents don't pile up work that nobody has looked at.
- Done: The shared “For” picker is used for the hold on new work while things wait for the owner.
- Done: Without a limit nothing changes, and there is none at first.
- Done: At the limit `non next` offers checks, mends and answers, and no new issue.
- Done: It tells the agent why, and what it can do meanwhile.
- Done: The top of "Waiting on you" says how many agents it holds up.
- Done: What the owner gives out by hand always starts.
- Done: A goal goes on with what runs, and starts no new piece.
- Done: One look by the owner frees one agent.

### 9i/11

- For: An agent comes back when there is something to do, and two of them can't keep each other awake.
- Done: It is off at first, and `non wake` says so.
- Done: An agent that comes back at a time goes on in the same conversation, and a line says when, with "Now" and "Stop".
- Done: If its AI plan is used up it rests, and it never turns to a key that costs money.
- Done: Chats that wake each other in a circle both rest after three times.
- Done: One chat is woken at most six times an hour at first, and any message of the owner's ends the waiting.
- Done: An appointment that was missed in a sleep comes once.
- Done: Nothing that somebody from outside writes wakes an agent.
- Done: All other tests that the plan names for this task pass, too.

### 9i/12

- For: The owner sees what agents have left running, and says on the running app itself what is wrong.
- Done: What an agent left running is listed with the time and the port, on the crew page and in its chat.
- Done: Stopping one leaves the agent and its other commands.
- Done: Only what Nonlinear started can be stopped.
- Done: Two worktrees never get the same port numbers.
- Done: With "Note" switched on, a press on the running app pins a note with a picture to that spot.
- Done: Whoever has the issue hears of the note with their next command.
- Done: While "Note" is on, the app itself gets no press.
- Done: All other tests that the plan names for this task pass, too.

### 9i/13

- For: The owner hears that the disk or the memory runs out before something breaks, and who uses it.
- Done: It is known which of the Mac's own calls say that memory is short, and what an idle Nonlinear uses.
- Done: Only real trouble is said, and each kind once until it is over.
- Done: It names who uses most among what Nonlinear started.
- Done: A disk that is nearly full comes with a list of what could go.
- Done: It never ends anything by itself.
- Done: A test with ten agents and ten chats writes down memory, processor and gigabytes written in a day.
- Done: All other tests that the plan names for this task pass, too.

### 9i/14

- For: Every new copy of a repository can be worked in at once, whoever made it.
- Done: What makes a copy ready stands in one file of the project, and runs for each new copy.
- Done: A new or changed line in it waits for the owner's yes in the app's own pane.
- Done: Nothing that a stranger's pull request brings is run.
- Done: It runs inside the fence, and gets no key that costs money.
- Done: If it fails, that is told and doesn't count as a try of the agent.
- Done: What has to be done before a copy goes runs first, and if that fails, the copy stays.
- Done: "Let an agent find out" says first what it costs, and what it finds waits for a yes.
- Done: All other tests that the plan names for this task pass, too.

### 9i/15

- For: The owner knows what a project lacks before agents work in it.
- Done: Each point says that it is there, not there or not known, and there is no grade.
- Done: No model is asked for it.
- Done: It says for which commit it looked, and when.
- Done: One press makes an issue out of a point that is missing, and only once.
- Done: It changes no file.
- Done: Before the first goal of a project the page of the plan names what is missing.

### 9i/16

- For: An agent can begin with an idea, and it can become a project later without losing anything.
- Done: "Work in a new folder" starts an agent there, and its files are kept from the first turn on.
- Done: It also works for what isn't code, such as a table.
- Done: Only the owner can pick a project's main folder for it, and the pick says what that means.
- Done: "Make it a project" keeps every file and the chat.
- Done: Its first commit comes after a yes that lists the files, those that may hold passwords first.
- Done: Nothing is ever made public by this.
- Done: All other tests that the plan names for this task pass, too.

### 9i/17

- For: When an AI program stops working after an update, the owner sees at once that the update was it.
- Done: A new version of a program is noticed when it is first started.
- Done: The page says which version last worked, and when.
- Done: A failure right after a change names the change.
- Done: The maker's own command for updating or going back is shown, and never run by Nonlinear.
- Done: Nothing is offered while an agent works with the program.
- Done: Nobody on the internet is asked for a newer version.
- Done: A small table of the versions that were tried is in `docs/`.

### 9i/18

- For: It can be seen on GitHub what an agent wrote and what the owner wrote.
- Done: GitHub's own terms for a second account and for an app were read, and what each may do is written down.
- Done: Both were tried in a throwaway repository.
- Done: As long as the owner's own name is chosen, nothing changes.
- Done: Comments and pull requests go out under the other name, if one is chosen.
- Done: The owner's own sign-in is never handed to an agent.
- Done: If the other sign-in has ended, that is said, and nothing goes out under the owner's name instead.
- Done: The owner has said yes to trying this on GitHub.
- Done: All other tests that the plan names for this task pass, too.

### 9i/19

- For: Nobody relies on a page that describes code as it was half a year ago.
- Done: When a merged pull request changes code that a page is about, the page says so and names the pull request.
- Done: A fact about changed code is marked "check again" before it gets into a brief.
- Done: An agent that takes work on these files gets the page in its brief.
- Done: A new check takes the mark away.
- Done: A file that got another name keeps its page.
- Done: A page that somebody may not see isn't shown to them by this.
- Done: 1,000 pages and a big merge take under 100 ms.

### 9i/20

- For: The owner finds their way in a long page, and asks about a word right where it stands.
- Done: The outline shows from two headings on, marks where one is, and a press goes there.
- Done: Dragging a heading moves its whole part.
- Done: Folding a part changes nothing in the page and is kept for each person.
- Done: An agent can read one part of a page alone.
- Done: "What does this mean here?" opens the guide for a word of Nonlinear's, without a model.
- Done: For a word of the project it looks into the owner's pages first, and asks a model only after a press.
- Done: "Shorter", "Plainer" and "Ask…" show the new text beside the old one.
- Done: All other tests that the plan names for this task pass, too.

### 9i/21

- For: The owner learns which pages are missing from what people and agents looked for in vain.
- Done: A search that finds nothing, or only something far off, is counted, and similar ones are one line.
- Done: What somebody may not see never shows through that list.
- Done: Each line has "Write it", "Let an agent draft it" and "Not needed".
- Done: Switched off, nothing of it is kept.
- Done: "Look for what no longer fits" runs only after a press, and says first what it will use.
- Done: What it finds stands beside the text and changes nothing.
- Done: "To tidy up" lists pages that were never checked, are overdue or have dead links.
- Done: All other tests that the plan names for this task pass, too.

### 9i/22

- For: Pages of one kind look alike and can be listed like issues.
- Done: A template for a page says what a good one looks like, to people and to agents.
- Done: A place in it that wasn't filled in is named.
- Done: What stands at the head of a page counts as its fields and stays as it was written.
- Done: Pages can be listed by a field, such as all accepted decisions, in a page and by `non`.
- Done: No template runs a script.
- Done: All other tests that the plan names for this task pass, too.

### 9i/22b

- For: Agents and people can propose changes without changing what the page says.
- Done: The shared “For” picker is used for agents allowed to decide on suggestions they did not help write.
- Done: Authors can withdraw. Trash and restore follow the page. Each answer and Undo checks rights again. A reviewer who lost access sees only "You can’t answer this any more".
- Done: Per-person and per-agent rights govern suggestions and decisions. The command and MCP tool require a current version and explicit approval, refuse authors and contributors and record the decider. A stale version returns the current text only with access.
- Done: The owner and following writers get one counted Inbox notice per page and author. Unanswered suggestions join it. The first decision clears that suggestion for everyone.
- Done: Mac notices for Suggested changes start on for people and off for agents. They offer Open only. These choices never silence the Inbox.
- Done: People receive answers in their Inbox. Agents get all answers together on their next turn. The same notices apply to issues, goals, decisions, rules and canvases.
- Done: The owner and agents can suggest first, then people with sharing. Read, suggest and write apply per page. Suggesting includes notes and replies. Agent writes become proposals with a reason and confirmation. Writers can also suggest.
- Done: The owner and writers can switch between Editing and Suggesting. People who can only suggest stay in Suggesting.
- Done: Each passage gets a decision, with linked edits grouped. Text, headings, pictures and table cells use underlines and strikethroughs with color and the screen reader labels “added” and “removed”, without visible plus or minus signs. Rewrites over half the page appear side by side by section.
- Done: Cards show author, time, reason, replies and Accept, Edit and Decline. The header counts suggestions and offers Next, Accept all, Decline all and Hide suggestions.
- Done: Only the owner, people who can write and agents explicitly allowed for this page can decide. Agents never decide changes they wrote or helped with. Suggestions follow moved text. Changed passages wait with both texts and a warning, even in bulk.
- Done: Accepting records both names in a new version. Undo brings back the page and suggestion. Declines stay in Past suggestions. The author hears the decision and any reason.
- Done: Search, passages and `non page` show current words and the waiting count. `--suggestions` shows proposals. Suggested in the Inbox lets you act on every passage in sync with the page. Nothing blocks work or appears in Waiting on you.
- Done: Issue descriptions, completion criteria, project goals and decisions use the same suggestion controls as rules and issue fields. Canvas versions keep Use this one and Remove.

### 9i/23

- For: What people miss most in such apps for notes is there, and a page is still plain text.
- Done: A table shows the sum, the count or the average under a column, and writes none of it into the file.
- Done: A picture can have a width, in a form that other programs read.
- Done: Status and owner can be changed right in a list of issues on a page.
- Done: Pages can have the labels that issues have.
- Done: The last word that is typed into the search counts as the beginning of a word.
- Done: All pages are in the folder that is kept up to date, and a test reads such a folder back into an empty Nonlinear.
- Done: All other steps of this task in the plan are done, too.

### 9i/24

- For: The owner asks the same small question about two hundred files and gets one table.
- Done: The shared “Who does it” picker is used for choosing who runs a job over a list, with the total across all items before starting.
- Done: “Do this for each…” and Inbox proposals open the same review of inputs, instructions, worker and limit. Only the owner starts the trial of three and approves the rest. Automations > Long jobs shows remaining work, Stop and Resume.
- Done: The list can be files, issues, pages or lines.
- Done: Every answer has the same form, or is asked once more.
- Done: It tries three first and shows them.
- Done: How many starts it takes, and how much of each AI plan, stands there before.
- Done: If it is stopped, what is finished stays and only the rest runs again.
- Done: If a plan is used up, it rests.
- Done: The result is one table that can be saved as a file.
- Done: All other tests that the plan names for this task pass, too.

### 9i/25

- For: The owner is told what would make sense next, and watches a job once before it runs alone.
- Done: "What would you do next?" gives three to five things, each with its reason, and calls a guess a guess.
- Done: While it looks around, it can write and send nothing.
- Done: Each of them becomes an issue or a goal by a press, or is dropped.
- Done: An automation that starts an agent begins watched, and its first run is while the owner is there.
- Done: What it asked for and got then is allowed for this job alone.
- Done: A later run asks only for what is new, and holds nobody up.
- Done: If the text of the job is changed, it is watched again.
- Done: All other tests that the plan names for this task pass, too.

### 9i/26

- For: The owner sees which choices an agent made by itself, and agents don't stand still while they are away.
- Done: The brief asks an agent to name the choices that it made inside its work.
- Done: A check shows them first.
- Done: "I'm away" is off at first, and with it on, both of its choices are still off.
- Done: It is the same switch in the menu bar, on the crew page and in the profile, and ends by itself at its time.
- Done: While away, an agent goes on with its own pick only for a question that can wait.
- Done: It never does that for a permission, money, a merge, a removal or a yes to a plan.
- Done: When the owner is back, all that was decided meanwhile is one list with "Undo".
- Done: All other tests that the plan names for this task pass, too.

### 9i/27

- For: Many small things that annoy people in such apps don't happen here.
- Done: A program with a running command, a helper or an open question never counts as quiet.
- Done: "Chats" shows what the owner began, and runs of goals and automations stand folded by project.
- Done: Each state of an agent says what it goes by, such as when it was last heard.
- Done: Before pairing, the phone says what it can't do yet, and all that is unsent says so.
- Done: If the owner turns it on, the phone's page also opens in a browser that was paired like a phone, with a phone's rights.
- Done: It was tried once each on an Android phone and an iPad, and what happened is written down.
- Done: All other steps of this task in the plan are done, too.

### 9i/28

- For: Whoever comes from another app or an older version finds what they look for.
- Done: What has moved leaves a line at its old place that says where it is now.
- Done: The words of other apps for our things find ours in the search.
- Done: Three to five people have tried the board alone, and each place where they stopped is written down.
- Done: "Only issues, no AI" is a switch, and with it on no screen has an entry for agents.
- Done: The setup asks for a second backup folder, and "How am I set up?" says when all copies are on this Mac.
- Done: `non` keeps a comment that it couldn't deliver and hands it in with its next command, and never a claim.
- Done: One page says what to do if the makers of Nonlinear stop.
- Done: All other steps of this task in the plan are done, too.

### 9i/29

- For: The way back, the last stop and the look for keys hold when somebody tries to break them.
- Done: After 500 hard stops in a repository of 50,000 files, with four agents writing, each file is whole and none is lost.
- Done: A fresh agent has tried to get past the last stop and the look for keys, and what it found is mended or written down.
- Done: It has tried to make two chats wake each other, with the same result.
- Done: In a night with an empty AI plan nothing went to a key that costs money.
- Done: The owner has let an agent break a throwaway project, has put it back and has taken that back, without a manual.
- Done: The owner has answered one sentence of a long answer and has let an agent ask first.
- Done: The results are in `docs/notes/stage-9i-results.md`.

### 10/1

- For: It is known what an agent on a rented computer can do before a door is opened for it.
- Done: The plan was read against today's code and corrected.
- Done: What can be tried on this Mac without internet was tried there.
- Done: The owner has said yes or no to two tries in the cloud with made-up words and no board.
- Done: What happened is written down, also for the programs that nobody tried.
- Question 1: Are agents in the cloud built at all?
- Pick: Only if one of my projects uses them
- Choice: Yes
- Choice: No
- Because: If all your agents run on the Mac, it gives you nothing but one more thing to look after.

### 10/2

- For: Before an agent outside of this Mac gets in, it is written down what could go wrong with that.
- Done: Each attack has a line: what somebody wants, what stops them, what stays possible, and the test that shows it.
- Done: An agent of another model family has read it and named what is missing.
- Done: Each point that it named is answered in the file.
- Done: What is left over stands there in plain sentences for the owner.

### 10/3

- For: An agent in the cloud gets in for one team and some days, and never by itself.
- Done: A cloud agent can do what is on its list and nothing else.
- Done: It gets no word of another team.
- Done: If two agents want the same issue, one gets it.
- Done: Its first stay waits for the owner's yes, and a no ends the ticket.
- Done: No more than two stays run at once on one ticket.
- Done: A ticket that has used up its day stops, and says until when.
- Done: If a ticket is ended, its stays end and their issues are free again.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May an agent in the cloud write facts into the shared brain, or check others' work?
- Pick: Facts wait for my yes, and it checks nothing at first
- Choice: Both
- Choice: Neither
- Because: Its text comes from a computer that isn't yours.

### 10/4

- For: Agents in the cloud never slow down the owner's phone.
- Done: A request that waits is answered the moment something is there, and after 20 seconds with "nothing".
- Done: If the Mac hasn't looked for more than 20 seconds, it says so at once.
- Done: Eight agents that wait don't hold up a phone.
- Done: Before the owner's yes an agent can only say hello.
- Done: What a stay left on the internet is gone a day after it ended.
- Done: A fifth ticket is refused at first, and the answer says where that number is set.
- Done: All cloud agents together use at most 40 percent of the day's allowance.
- Done: All other tests that the plan names for this task pass, too.

### 10/5

- For: An agent in the cloud uses the same commands as one on this Mac.
- Done: The same command gives the same answer here and in the cloud.
- Done: If there is a Nonlinear on the same computer, `non` uses that one and not the ticket.
- Done: A claim that got no answer counts as not made.
- Done: A comment that got no answer is kept and sent later.
- Done: While the owner's Mac sleeps, no command takes longer than 5 seconds.
- Done: Ten commands at the same moment each arrive once.
- Done: If the rented computer is copied, the copy counts as a stay of its own.
- Done: All other tests that the plan names for this task pass, too.

### 10/6

- For: Everybody who reads something sees whether an agent outside of this Mac wrote it.
- Done: What a cloud agent wrote is marked wherever another agent reads it.
- Done: The owner sees a small cloud beside it.
- Done: What it wants to add to the shared brain is in no brief before a yes, and says afterwards who proposed it.
- Done: A cloud agent can't say that yes.
- Done: If the owner changes such a text, only their own words lose the mark.
- Done: A file from there is treated by the Mac like one that was downloaded.
- Done: If the team wants it, an issue from there isn't offered to agents before somebody here has looked at it.

### 10/7

- For: The Mac answers agents in the cloud, also after it was asleep, and does nothing twice.
- Done: A hello with a wrong or ended ticket gets no answer and is counted.
- Done: The owner's yes comes from the Mac or the phone, and until then the agent only hears "wait".
- Done: If a ticket ends in the middle of a command, the command isn't done.
- Done: A ticket that was ended stays ended after an old backup was put back.
- Done: If two computers use the same stay, both are ended and the owner is told.
- Done: A claim that was wanted until a certain time isn't made after it.
- Done: Comments that waited while the Mac slept are taken in their order.
- Done: All other tests that the plan names for this task pass, too.

### 10/8

- For: The owner copies one text, and an agent in the cloud is ready to work.
- Done: A hook in the cloud is done within 2 seconds, whatever the network does.
- Done: At most one sign of life is sent in 5 minutes.
- Done: Beginning and end of a session count as they do on the Mac.
- Done: What waits for the agent comes with its next command.
- Done: The script stops with a sentence if the program that it loads isn't exactly the expected one.
- Done: It can run twice without harm.
- Done: The ticket is never in the script itself.
- Done: All other tests that the plan names for this task pass, too.

### 10/9

- For: The owner sees which agents work outside of this Mac and ends them with a press.
- Done: The shared “Who does it” picker is used for choosing the one agent named on a cloud ticket.
- Done: The page begins without a chosen team.
- Done: The ticket is gone from the page after leaving it.
- Done: "End it" works at once and says which issues are free again.
- Done: Each new stay makes a line in the inbox.
- Done: What an agent there wants to add to the shared brain has "Yes" and "No".
- Done: "No cloud agents" ends all of them.
- Done: No agent and no other program can reach this page.
- Done: The owner has said yes to the drawings.
- Question 1: Which team may agents in the cloud see?
- Pick: A public project, which I will name
- Choice: Another team, which I will name
- Because: Choose one whose words wouldn't hurt if a stranger read them.

### 10/10

- For: The owner lets a cloud agent in or throws it out while they are away from the Mac.
- Done: The phone shows the digits with "Yes" and "No, end it".
- Done: A ticket can be ended from the phone.
- Done: The notice names no team and no issue.
- Done: A ticket can't be made on the phone.

### 10/11

- For: Cloud agents are tried hard on this Mac before one real one gets in.
- Done: If a cloud agent and one on the Mac want the same issue 1,000 times, one of them has it each time.
- Done: A long simulated day with four cloud agents, two phones and two sleeps uses less than 30 percent of the free allowance.
- Done: A made-up word that stands in an issue is found nowhere on the internet's side and in no log.
- Done: A stolen or ended ticket opens nothing that it shouldn't, tried with every kind of call.
- Done: A claim that waited while the Mac slept isn't made hours later.

### 10/12

- For: The door for cloud agents is attacked before it opens.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Nothing was tried against Cloudflare, Anthropic or OpenAI, only against copies on this Mac.

### 10/13

- For: A real agent in the cloud works on the owner's board, and nothing opened without their yes.
- Done: One page says what opens, what the attack found, what stays open, and how to end it.
- Done: The owner has said yes to that page in their own words. Without it cloud agents stay switched off.
- Done: The owner has put up the new version, and it was looked at from outside again.
- Done: The owner has tried it with a test copy: a ticket, a claim, a question, a sleep of the Mac, and the end.
- Done: One real team has used it for a week.
- Done: The results are written down.

### 11/1

- For: It is known whether an editor and a terminal can live safely in the app before they are built.
- Done: The plan is read against the code and the plans that it touches.
- Done: Every question of the plan's table has an answer that was seen, or the other way is taken.
- Done: It is known whether the terminal can be kept apart from our own page and from the running app.
- Done: The owner has said yes to each drawing before it is built.
- Question 1: Codex can use one of your usage resets by a button in Nonlinear. May there be one?
- Pick: Yes, with a question each time
- Choice: No, only show how many there are
- Because: It saves the way to another app, and a reset is gone once it is used.

### 11/2

- For: Before the window can change code and run programs, it is written down who could misuse that.
- Done: One page for the owner says what is worth protecting, every way in, what stops it and what stays open.
- Done: The ways into the window that were there before were looked at again with a terminal in mind.
- Done: An agent that didn't write it has looked for three attacks that are missing in it.
- Done: The owner has read the first page.

### 11/3

- For: The owner says at a line of code what should be different, and files with passwords stay closed.
- Done: Only folders of repositories that the owner added can be opened.
- Done: The main copy of a repository can be looked at and not changed at first.
- Done: Nothing in git's own folder can be opened.
- Done: A file that usually holds passwords shows only its name, and opens to be read after "Show it anyway".
- Done: A name that the owner took off that list opens, and no other does.
- Done: A file that starts programs by itself says so.
- Done: A note stays on its lines when others are added above.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Drafts, notes on lines and versions of code that you saved go into the backups, also into the second folder. Is that fine?
- Pick: Yes
- Choice: No, keep code out of the backups
- Because: It is what makes "nothing lost" true.

### 11/4

- For: The owner watches what an agent changes, as it happens.
- Done: A file that was saved shows within a second.
- Done: Everything that changed since the branch began is shown.
- Done: It also works without a main branch and without GitHub.
- Done: Files that git ignores never show.
- Done: A repository that answers slowly is asked less often.
- Done: Fifty thousand files don't slow down a claim.
- Done: If the Mac's news about a change gets lost, the next look finds the change.
- Done: All other tests that the plan names for this task pass, too.

### 11/5

- For: An agent hears of a note on its code and answers it at the same place.
- Done: `non notes` lists the notes on code with their lines, the quoted code and the answers.
- Done: `non note 4 "…" --did` answers a note and names the commit that did it.
- Done: An agent can write a note itself, for the owner or for another agent.
- Done: `non wait` ends when a note comes.
- Done: A note by an agent is never told as the owner's.
- Done: The end of an answer from `non` says that there is a note, and where.
- Done: A note reaches whoever has the issue now.
- Done: All other tests that the plan names for this task pass, too.

### 11/6

- For: The owner reads an agent's code beside its issue, without another program.
- Done: “Looks right to me” and “Something is odd…” add an issue comment naming the version shown. Tell the agent now if working, otherwise at the beginning of its next turn. The little “i” explains that neither reply approves the work.
- Done: A file that an agent saves changes on the screen within a second, and the owner's place stays.
- Done: Only the list and one file are open at first.
- Done: Two thousand changed files scroll without a frame over 32 ms.
- Done: A file that a program made is folded, a hidden one says why, and a picture shows both versions.
- Done: Lines are marked by mouse or keyboard, and N writes a note there.
- Done: A note moves with its lines, and one whose lines are gone stands at the top with the old ones.
- Done: Letters that nobody can see are shown.
- Done: All other tests that the plan names for this task pass, too.

### 11/6b

- For: The owner follows what happens and talks about it at the same time.
- Done: A sent quote retains its excerpt, issue and folder through edits, moves and a closed working copy. Changed lines show the present file alongside or explain why it is unavailable.
- Done: A sidebar beside each chat has tabs, and each can show all changes of an issue, one changed file, an attached file, who is here, or background tasks.
- Done: Tabs can be added, moved, closed and opened again, and each chat keeps its own.
- Done: With an agent, the changes follow the issue it is working on, unless the tab was pinned.
- Done: Marked lines go into the text box as a quote, with the file and the line numbers.
- Done: What is typed, the place in the talk and the place in the file all stay when something new comes.
- Done: In a small window the sidebar takes the place of the talk, and one press goes back.
- Done: Direct messages show the agent’s tasks and issue rooms follow the current claim, including after a handoff.
- Done: `web/tests/chat-sidebar.spec.ts` passes in WebKit across light, dark, and small windows.

### 11/7

- For: Watching agents at work is tried with real ones before it counts as done.
- Done: A real session in the Claude app and one in Codex have worked on two issues for an hour, and five notes on their code were answered at the right lines.
- Done: The largest repository on this Mac was measured, also during a full build.
- Done: A made-up word in every kind of file with passwords is found in no answer, no log and no backup.
- Done: Everything works by keyboard alone, with VoiceOver and in the smallest window.
- Done: The owner has watched both sessions and written the notes.
- Done: The owner has used it for a day.
- Done: All other steps of this task in the plan are done, too.

### 11/8

- For: The owner looks at a change on the way, as far as they allow code on the phone.
- Done: Without the owner's yes for a repository only names and numbers go to the phone.
- Done: A file that may hold passwords, one that a program made and one over 1 MB go only by name.
- Done: No code goes out by itself.
- Done: A note written on the phone finds its lines, though they moved meanwhile.
- Done: A note written while the Mac sleeps arrives.
- Done: Writing notes is the only new thing that a phone may do.
- Done: Long lines wrap, and a line can be marked with a finger.
- Question 1: May code go to the phone?
- Pick: Yes, sealed, only what I open there, and off for each repository until I turn it on
- Choice: No, only names of files and my notes
- Because: Nobody on the way can read it, but it is on the phone then.

### 11/9

- For: Somebody can change code while an agent works on the same file.
- Done: Keep both edits first. “Ask an agent” goes to the agent on the issue or opens the shared “Who does it” picker. Keep all three manual choices throughout. Compare the proposal with the current file. Only “Save this” writes it. A further edit marks the proposal old and blocks that save.
- Done: If two write in one file, no line is lost.
- Done: If both changed the same lines, nothing is written and both are shown.
- Done: A program that still has the file open loses nothing.
- Done: If somebody else writes at that very moment, it is noticed.
- Done: Cut off at any step, the file is whole.
- Done: Only what was changed changes in the file.
- Done: A full disk and a folder that can't be written say so.
- Done: All other tests that the plan names for this task pass, too.

### 11/10

- For: The owner mends a line of code right where they see it.
- Done: Keep both edits first. “Ask an agent” goes to the agent on the issue or opens the shared “Who does it” picker. Keep all three manual choices throughout. Compare the proposal with the current file. Only “Save this” writes it. A further edit marks the proposal old and blocks that save.
- Done: What an agent writes comes in while the owner types, and their words and their place stay.
- Done: If both changed the same place, there are three choices for each, and the file is written after the last one.
- Done: Undo takes back the owner's typing and never the agent's lines.
- Done: ⌘S saves and says so.
- Done: Closing with text that isn't saved keeps a draft and says so.
- Done: After a crash the draft is offered, with what changed since.
- Done: If the owner's lines were taken out by somebody else, the window says so and can put them back.
- Done: All other tests that the plan names for this task pass, too.

### 11/11

- For: The owner runs a command without leaving the app, and nothing else in the window can.
- Done: No action that a page, an agent or a phone can ask for starts a program.
- Done: Commands run only in a pane that the app itself draws.
- Done: A press in the first moment after the pane has appeared counts for nothing.
- Done: The folder in which a command runs comes from the app.
- Done: Paid keys and Nonlinear's own keys aren't in reach of what runs there.
- Done: A program goes on when the window is closed.
- Done: Closing its pane ends the program with everything that it started.
- Done: All other tests that the plan names for this task pass, too.

### 11/12

- For: The owner tries what an agent built with one press.
- Done: Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun.
- Done: A command that Nonlinear proposes is never run by itself.
- Done: A command is written and changed only in the app's own pane.
- Done: If an agent changed what stands behind a command, "Run" asks again and shows both.
- Done: "Run" and "Test" say in words whether something runs, passed or failed.
- Done: "Send to the issue" puts the last 200 lines on the issue after they were shown.
- Done: Two worktrees can run at once, and the second one is told in plain words if its port is taken.
- Done: At first only an address on this Mac is shown beside the code, and never Nonlinear's own.
- Done: All other tests that the plan names for this task pass, too.

### 11/13

- For: The owner finds a word in a big project at once.
- Done: In 50,000 files the first hits come within 200 ms and all within 2 seconds.
- Done: A new search ends the one before.
- Done: At most 2,000 hits show, and the page says so.
- Done: Files that git ignores and files over 5 MB are left out.
- Done: Files that may hold passwords are never opened.
- Done: A pattern that can't be read is explained.
- Done: Files can be found by name, with the changed ones first.
- Done: All other tests that the plan names for this task pass, too.

### 11/14

- For: The editor and the terminal are attacked and tried before the owner may turn them on.
- Done: A fresh agent has attacked them on a test copy, and what it found is mended or written down.
- Done: An hour with three writers in one worktree and 50 hard stops lost no line that somebody had saved.
- Done: A long day with three terminals, two running apps, a sleep and a pulled disk took at most one and a half times the memory of its first hour.
- Done: Everything works by keyboard, with VoiceOver and in the smallest window.
- Done: The owner has read one page of what was tried, what was mended and what stays open.
- Done: The owner has said yes to turning the pane on. Without it, it stays off.

### 11/15

- For: The owner talks with an agent and sees its code at the same time.
- Done: Pressing an issue in a chat opens its code beside the conversation.
- Done: The chat of whoever has the issue opens beside its code, and a new one can begin there.
- Done: Code that is marked goes along with a message, with its file and lines.
- Done: A chat stands in one place only.

### 11/19

- For: The editor knows the project's own language, as big editors do.
- Done: Offer only a correction from the language helper. Preview “Change it to ‘since’” in the line, apply only to the matching version and leave the buffer unsaved. Otherwise say “The file changed. Ask again.” ⌘Z undoes the change.
- Done: Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun.
- Done: Nothing starts without the owner's press in the app's own pane for this repository.
- Done: Nothing is downloaded, and what is missing is named with its maker's page.
- Done: Whatever would run a command is refused.
- Done: Giving something a new name changes all its files or none.
- Done: Files outside of the folder and files that may hold passwords are left out of every answer.
- Done: If the language server hangs or takes over 4 GB, it is stopped, and the editor goes on without it.
- Done: It stops after 10 quiet minutes.
- Done: All other tests that the plan names for this task pass, too.

### 11/20

- For: The owner answers what reviewers wrote on GitHub without going there.
- Done: Send a failed test or editor remark as a note on code. Use the agent on the issue or the shared “Who does it” picker. Show the command and last 200 lines before sending and attach them to the note. Replies stay on the note. Mark it “Passed since” after a successful rerun.
- Done: GitHub's threads stand at their lines, and older ones at the lines for which they were written.
- Done: Notes from here and threads from GitHub look different, and only a press turns one into the other.
- Done: A stranger's words are marked, and reach an agent only as information.
- Done: Answers are collected and go out together, after one question that shows exactly what will be public.
- Done: A review goes out as a comment, and the owner's yes is Nonlinear's own check.
- Done: If GitHub refuses something, the page says so and the words stay.
- Done: What waits for a look is sorted by what holds up the most.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May Nonlinear answer review comments on GitHub in your name?
- Pick: Yes, collected and after one question
- Choice: No, only show them with a link
- Because: Everybody can read them in a public repository.

### 12/1

- For: It is known for each AI program whether it can just talk, without touching anything.
- Done: The owner has run the trial with real accounts, and it is written down whether each program can be kept from using tools.
- Done: A model on this Mac was tried, first Splash and then llama.cpp, Ollama and LM Studio, each on a quiet Mac.
- Done: A model on another computer was tried, if there is one.
- Done: It is written down how tabs that can be dragged work in the Mac's own web view, also with VoiceOver.
- Done: The results are in `docs/notes/stage-12-trial.md`, and the plan is corrected.
- Question 1: May a model on this Mac be started for a few minutes to try it, when nothing else is running?
- Pick: Yes, I will say when
- Choice: No, build it with a stand-in
- Because: It takes much of the memory. Without it the page says "Not tried yet".

### 12/3b

- For: The owner talks with Claude on their own plan, and it can do nothing but talk.
- Done: The answer, the thinking and the used tokens show as Claude Code sends them.
- Done: Claude Code is started with exactly the expected command, for every setting.
- Done: The owner's words and files are not in the command and not in a log.
- Done: If the program has any tool, it is ended, shows nothing of an answer and says why.
- Done: The owner has said yes to one real message, and it was answered.
- Done: No hook of the owner's or of a project runs in such a chat.
- Done: An account without a plan isn't started, and the owner is told before the first message.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Claude Code and Codex keep a copy of each chat of their own. What does Nonlinear say when you empty the trash?
- Pick: That they are there and where, so that I can remove them
- Choice: Nothing
- Because: Nonlinear removes only what it made itself.

### 12/4

- For: The owner talks with ChatGPT's models on their own plan, and they can do nothing but talk.
- Done: Every tool and tool server is switched off by name when a chat begins.
- Done: If the program does anything but talk, its answer is ended.
- Done: A line that it writes to the owner stands in the chat as the model's words.
- Done: Only a sign-in with a ChatGPT plan is used.
- Done: Models, effort steps and "Fast" are those that Codex itself lists.
- Done: Effort steps that need helpers aren't offered.
- Done: What costs money beyond the plan is off at first and says so.
- Done: All other tests that the plan names for this task pass, too.

### 12/5

- For: The owner talks with a model on their own Mac, whichever program runs it.
- Done: Words, thinking, the end and the number of tokens come out the same for each kind of program.
- Done: The number of tokens includes those that the program had kept from before.
- Done: An answer that breaks off is marked "Stopped here", and never looks like a whole one.
- Done: A program that answers in no form that Nonlinear speaks isn't offered, and the page says so.
- Done: A form that nobody has tried says "Not tried yet" until the first clear answer.
- Done: If a program loses a form with an update, it is asked again, and no message is sent twice.
- Done: The owner has started each of their setups once, and it was as fast as with their own script.
- Done: All other tests that the plan names for this task pass, too.

### 12/5a

- For: It is certain that a key kept by Nonlinear is safe in the Mac's real Keychain.
- Done: The owner has run the test `the_real_keychain` once.
- Done: It is written down whether the Mac asks again after the app was built anew.
- Done: What the Mac asked, and when, is written down.

### 12/5b

- For: A model from a single file runs by a press, and is shut in while it does.
- Done: The program that is started is `llama-server`, and it ends together with Nonlinear.
- Done: It is started with exactly the options that the plan names, for the file that the owner picked.
- Done: Its own tools, a port for others and fetching from the internet are off. Each has its own switch that says what it opens, and turning one on needs the owner's yes in the Mac's own window.
- Done: No setting in the owner's own environment can turn one of these on.
- Done: It can read the model's files and nothing else of the owner's, unless they chose otherwise.
- Done: If it doesn't start, the three usual reasons are explained in plain words.
- Done: The owner has said when a model could be tried on their quiet Mac, and one that was there already has answered.
- Done: All other tests that the plan names for this task pass, too.

### 12/5c

- For: Models that the owner already has in Ollama or LM Studio are there to talk with.
- Done: An address on this Mac is accepted, and any other is refused with a sentence.
- Done: If something else than the chosen program answers at the address, no word is sent, and the page asks.
- Done: If the program lets others in, too, the page says so and where to change it, and it can still be used.
- Done: Ollama's own list of models is shown, and Nonlinear never makes it fetch or remove one.
- Done: If a model keeps too little in mind, the page says where in Ollama that is set.
- Done: Models that run in Ollama's cloud are left out at first and counted.
- Done: The owner has said yes to one try with Ollama and one with LM Studio, and what wasn't tried says "Not tried yet".
- Done: All other tests that the plan names for this task pass, too.

### 12/5d

- For: A strong computer in the next room does the thinking for the owner's Mac.
- Done: Each kind of address is accepted or refused as the plan's table says.
- Done: Addresses that cloud companies use inside of their own networks are refused.
- Done: Two Macs with a cable between them work.
- Done: A name that leads to two addresses is used only if both are fine.
- Done: If a name led home and now leads somewhere else, nothing is sent.
- Done: If the address belongs to a company, the owner can use it here or add it as an API key.
- Done: The owner has talked with a model on another computer, if they have one.
- Done: All other tests that the plan names for this task pass, too.

### 12/5e

- For: Whoever has never run a model themselves gets to one without help.
- Done: The ways to a model on this Mac, to another computer and to old conversations are walks, one thing on each page.
- Done: Each step is looked at by Nonlinear, not only ticked by hand.
- Done: Each likely failure was made to happen once, and the page says what to try first.
- Done: Taking one away says what stays on this Mac.
- Done: The tests that hold for every walk pass for these three.

### 12/6

- For: The owner chooses who answers, and reads along while the answer is written.
- Done: Enter in "New chat" starts the model that was used last.
- Done: Typing finds a model by its name, its account and its company.
- Done: An account that isn't signed in stands last with "Sign in…".
- Done: Each allowance that covers the model says what is left, or "Not known", the one with the least left first.
- Done: The words appear as they come, and the page follows them only while it is at the end.
- Done: A very long answer that is still coming doesn't make the page stand still.
- Done: The page and the list show real chats and real models, and what is typed gets a real answer.
- Done: All other tests that the plan names for this task pass, too.

### 12/7

- For: The owner follows several conversations at once and puts each where they like.
- Done: A chat can be put at each side of another one, into its tabs, or by itself.
- Done: The place where it would land says so in words.
- Done: The lines between chats can be moved by mouse and by the arrow keys.
- Done: Everything can also be done by keyboard, from the command menu.
- Done: The page looks the same after a restart.
- Done: The cross at a chat only puts it away, and never stops an answer.
- Done: The chats are the real ones, and none that are made up.
- Done: All other tests that the plan names for this task pass, too.

### 12/7b

- For: A chat has the small things that everybody knows from other programs.
- Done: Esc stops an answer, and one sees what the agent does and for how long.
- Done: One gets back to the end, copies a piece of code, sees the time of a message, and gets back what was sent.
- Done: A chat can be searched, archived, marked as unread and saved as text.
- Done: A notice comes when a chat answers or asks while one looks elsewhere, and it can be switched off.

### 12/8

- For: The owner makes a model think harder or answer faster, and sees when that costs something.
- Done: The small window shows exactly what this model can do, so a new step appears by itself.
- Done: What is set counts from the next message, and the button beside the text field says it.
- Done: What costs money beyond a plan is off at first, says so in plain sight, and is confirmed in the Mac's own window.
- Done: What uses more of the plan says so before it is pressed.
- Done: For a model of the owner's own each number can be dragged and typed, and has its limits.
- Done: The settings are those of the real model, and what is set there reaches it.
- Done: "Custom instructions" for a chat are said in front of its next message.
- Done: All other tests that the plan names for this task pass, too.

### 12/9

- For: Chats are attacked and used for a day before the owner relies on them.
- Done: A fresh agent has attacked them with the window's key and a script in the page, and what it found is mended or written down.
- Done: An hour with six chats and 30 hard stops lost no word that was shown, doubled none and left no program behind.
- Done: A model on this Mac answers while Nonlinear's own tests run, and neither breaks the other.
- Done: Everything works by keyboard, with VoiceOver, in the smallest window and in every theme.
- Done: The owner has used it for a day, and each place where they stopped is written down.

### 12/9b

- For: What the owner has talked about elsewhere can be read and searched here.
- Done: “Choose…” in ProjectSettings opens ProjectImportedChats in the style of ChatsBringChoose. Show 12 of 40 ticked at the top, search all 40, and show each chat’s company and import date. “All 40” and “None” cover this project’s current imports only. A tick counts for this chat only.
- Done: Imported chats start private. A yes at import counts for exactly the chats chosen there, never for earlier or later ones. Each project shows how many of its imported chats its agents can search, read and use in the shared brain, and lets the owner choose them one by one.
- Done: A link to a shared conversation is fetched only after a sentence about that and a press.
- Done: The files of ChatGPT, Claude and the other companies that the plan names are read, each in its own form.
- Done: From which company a file comes is known by what is in it, and not by its name.
- Done: From a broken file everything comes that is whole.
- Done: A very big file doesn't fill the memory.
- Done: Nothing is saved before the owner's press.
- Done: The owner has brought in one real export, or has said that they don't want to.
- Done: All other tests that the plan names for this task pass, too.

### 12/9e

- For: Somebody who has worked with Claude, ChatGPT or Gemini doesn't have to explain themselves again.
- Done: What another AI remembers comes in by a question that the owner copies there and an answer that they paste here, one line for each thing, and each can be changed or left out.
- Done: The files and instructions of a project come in as pages, files and rules of a project here.
- Done: Files with rules on this Mac are found after a press, shown, and taken in or only linked. The files themselves stay as they are.
- Done: Nothing counts for an agent before the owner's yes, and the whole can be taken back.

### 12/9c

- For: The owner's conversations don't vanish because a program clears up after a month.
- Done: "For good" keeps a conversation in Nonlinear's own copy, whatever the program does.
- Done: "As the company does" copies nothing and changes nothing.
- Done: How long the program itself keeps them is only ever made longer.
- Done: A settings file that was there before is changed only after a press.
- Done: Copies are made before the program clears up.
- Done: What was gone before Nonlinear saw it is named.
- Done: The owner has said yes or no to Nonlinear changing how long Claude Code keeps its conversations.
- Done: All other tests that the plan names for this task pass, too.

### 12/9d

- For: Whoever has a ChatGPT plan can talk without installing Codex.
- Done: A chat can use a ChatGPT plan without the Codex program, and sends no tool along.
- Done: Each message sends the chat so far, and a long chat that is shortened says so.
- Done: The page says "Using ChatGPT plan", and never that OpenAI keeps nothing.
- Done: When the plan is used up, the chat keeps what was typed and offers a key or Codex. Neither happens by itself.
- Done: One real sign-in and one real answer were tried.

### 12/10

- For: Before an agent in a chat may change files, it is written down who could misuse that.
- Done: Each danger that comes with agents who have files and commands has the test that holds it, and says what stays open.
- Done: An agent that didn't write it has looked for three attacks that are missing in it.
- Done: The owner has read the first page.

### 12/11

- For: An agent starts only by a press that no web page and no agent can imitate.
- Done: The app draws a pane that no page of ours can reach.
- Done: An agent is started only from there.
- Done: The tests of the workbench's pane pass here, but for those about a terminal.
- Done: It stays switched off until the attack on chats that work.

### 12/12

- For: The owner talks with Claude Code in Nonlinear while it works in a project.
- Done: A chat that only talks never gets a tool, and one that works is always a new program that the owner started.
- Done: Before it starts it is checked that the account uses a plan, and not a key that costs money.
- Done: It asks before each change if that was chosen, also if the owner's own settings say something else.
- Done: What the project itself would start is listed, and needs a press the first time and whenever it changes.
- Done: A question that nobody answers waits, and holds up nobody else. Its questions are answered only in the pane that the app itself draws.
- Done: After a crash or a sleep the conversation goes on, and an open question is asked again.
- Done: Long command output for an agent keeps both ends and every error line, counts omitted lines and gives a command to read the full output.
- Done: All other tests that the plan names for this task pass, too.

### 12/13

- For: Not only Claude, but each AI program of the owner's can work in a project here.
- Done: Codex may change files in its folder and asks before anything else.
- Done: It asks for each command and each file.
- Done: A message can be sent while it is at work.
- Done: A usage reset is used only after a question, and only once however often it is pressed.
- Done: Programs that speak the common language for agents (ACP) can be started, carried on and ended, and ask in their own words.
- Done: Antigravity never works without asking, or the page says why that can't be prevented.
- Done: The owner has had one real conversation with each program that they have.
- Done: All other tests that the plan names for this task pass, too.

### 12/13b

- For: The owner uses an AI program that nobody here has heard of.
- Done: It is the same work as adding such a program by its command in the project "OpenRouter and other services", and closes with it.
- Done: The page on which a program is added is drawn, and the owner has said yes to it.
- Done: A program that nobody tried says so, and can be used.

### 12/13c

- For: The owner says once where a project's code is, and every chat knows it.
- Done: A project has a folder on this Mac and a repository at GitHub, either of them alone or both, and a folder's own repository is offered and never linked by itself.
- Done: A new chat, an orchestrator and its agents begin with the project's folder and branch, say so in one line, and can be told otherwise.
- Done: A folder that is gone is said before anything starts.

### 12/13d

- For: An agent that works in Nonlinear can do what it can in its own app.
- Done: The shared “For” picker is used for memory and tools.
- Done: Memory, rule files, skills, MCP servers, hooks, helpers and web each have a setting for all agents, for a project, for an agent and for a chat, and begin with "As in its own app" where the chat works in a project.
- Done: What isn't open in Nonlinear yet says so.
- Done: A program saves a memory in its own folder without a question, unless the owner wants to be asked, and nothing beside that folder.
- Done: "Ask before saving memories" is a setting of its own, at the same levels and by AI: follow the chat's permissions, always or never. The nearest choice that isn't "Default" counts.
- Done: An attack on each of them has been tried before it is opened.
- Done: Where memory is set, it says that Codex shares one memory across all projects, with an "i" for the rest.

### 12/13e

- For: The owner explains themselves and their projects once.
- Done: The shared “For” picker is used for “About you”, project knowledge and pages given to agents.
- Done: "About you" is written at Rules, says who gets it, and never leaves with something that is shared.
- Done: A project's settings lead to what agents should know about it, and it is the same text as in its shared brain.
- Done: A working chat begins with it, with the rules and with its issue.
- Done: A page marked "Always give to agents of this project" is in every brief of that project, and the pages that fit an issue stand in its brief.
- Done: The shared brain can be looked through for doubles, contradictions and what is out of date, and nothing changes without a yes.
- Done: Rules, tools and what the agent should know stay first and unchanged across turns. Times, counts and news follow. Anything left out says how to read it in full.
- Done: A fixed sample brief stays within 8,000 characters in a test that never trims the brief to fit.

### 12/13f

- For: The rule files of every AI are seen and changed in Nonlinear, for everything and for one project.
- Done: Rules lists the files for everything, a project's settings list those of the project, and both say who reads them.
- Done: A file is changed only by the owner's press, and one that changed outside in between is never saved over.
- Done: An agent asks before it changes a rule file.
- Done: A project with several files can have one text for all AIs, Gemini too, and no sentence is lost on the way.
- Done: "What agent-b really gets" names the files, and what was cut off or skipped.
- Done: Rules that a project brings along are off until the owner has said yes to them, and are asked about again when they changed outside.
- Done: The setup offers to use rule files as they are, and looks for none before the press.
- Done: An import of AGENTS.md alone or two identical rule files send the text once. Both files are named and can be read in full, with any omission explained.

### 12/14

- For: The owner sees beside each conversation what that agent is working on.
- Done: A claim, a new status and an opened or merged pull request of the agent show beside the chat within a second.
- Done: The issue that it works on stands first.
- Done: An agent without work says so.
- Done: Chats that wait for the owner stand out in the tabs and in "Waiting on you".
- Done: The line under each conversation says project, folder, branch, whether it is an own copy, what it may do and how full it is.
- Done: Commands and changed files are short lines that open.
- Done: Each chat says which account it uses and what is left of it.
- Done: Closing a chat doesn't stop the agent, and the window says so.
- Done: All other tests that the plan names for this task pass, too.

### 12/15

- For: An agent that wants to do something more asks, and only the owner's own press lets it.
- Done: “Ask for another way” means No with a reason. Keep the command refused, send “Do it another way:” with the owner’s words and ask anew about any replacement.
- Done: The shared “For” picker is used for permissions for actions.
- Done: What an agent wants to do stands in the chat in words, and the buttons are in the app's own pane, with the exact command and its folder.
- Done: Line breaks and unseen letters in a command are made visible.
- Done: The answers are "Allow once", "Allow in this chat", "Always in this project" and "Don't allow…" with a reason.
- Done: What is always allowed stands in a list at the project, and each line can be taken away.
- Done: If four agents ask at once, they are a list, and a press never lands on the next one.
- Done: Nothing is ever allowed because of words in a message, a room or a note.
- Done: What agents may do without asking has three steps with the same names everywhere, and begins with "Ask me before anything".
- Done: When "Go ahead" expires, the current step finishes and the guard refuses new steps under the old permission. Nonlinear restarts the program in the same chat with the stricter setting unless a trial proved it can apply the change while running. The next step asks either way.
- Done: All other tests that the plan names for this task pass, too.

### 12/15b

- For: Small chores cost nothing of the owner's AI plans, because a model on their own computer does them.
- Done: The shared “For” picker is used for permission to ask a local model for help.
- Done: It is off until the owner has turned it on for that agent.
- Done: An agent can't choose the model or the computer.
- Done: The model gets the task and the files, and nothing else.
- Done: It has no tools, and a task that asks for one ends there.
- Done: Twenty small tasks were done by the owner's own model, and it is written down how many were right.
- Done: A hidden file or one outside of the folder isn't sent.
- Done: The owner has said yes to trying how long each company's program waits for an answer, and that is written down.
- Done: All other tests that the plan names for this task pass, too.

### 12/15c

- For: Working beside an agent goes without detours.
- Done: "/" and "@" work in the text field.
- Done: How much of the work shows can be chosen, and a plan can come first in a single chat.
- Done: Notes on lines go out together, and a question on the side leaves no trace in the talk.
- Done: The line under a conversation says the branch, its state and what the agent may do at every width.

### 12/15d

- For: What one wants to do with a message, or needs next, is right there.
- Done: The shared “For” picker is used for “Go ahead” and permissions by AI.
- Done: The chat shows the effective source, including a required program question. Chat and agent precede project, strictest team, AI and all chats. The conflict choice compares the project or, in its absence, the team with the AI. Expiry sets that scope to "Ask me" even over another grant.
- Done: A new chat begins at any message, and the old one stays whole.
- Done: On the owner's messages, the time, Copy, New chat from here and More appear on hover or focus and stay hidden at rest. More includes "Edit and send again".
- Done: "Quote" beside a selection quotes only those words. "Quote" below "Copy as Markdown" quotes the whole message. Both leave an unsent quote with the cursor below it.
- Done: A message can be marked as a chapter, read aloud, quoted, and made into an issue, a page or a fact.
- Done: Under an answer stands how many files it changed, with the lines, and each opens beside the chat.
- Done: Above the text field stands what runs in the background and what fits next, and each of these can be switched off and moved.
- Done: Suggestions come from rules on this Mac and ask no model.
- Done: "Go ahead" is one press, for all conversations or one, for an hour, a time of one's own or always, says how long it holds, always shows, and is found as "Bypass permissions" and "Full Access".
- Done: New websites and the enabled last stop for dangerous removals still ask. The active warning shows at every width even with Permissions hidden, including when inherited from All chats, an AI, a team, a project or an agent. The Permissions row says "Go ahead always shows".
- Done: If "Go ahead" expires while the program runs, only the current step can finish without asking. The next step asks in the same chat.
- Done: Each AI can have permissions, tools and memory settings of its own, and the owner chooses what counts when a project and an AI don't match.
- Done: In Settings > Permissions, "Apply to all…" lists every AI, team, project, agent and chat setting it replaces. Undo restores them all.

### 12/16

- For: The owner's own model works in a project like any other agent, after all of it was attacked.
- Done: A model of the owner's own works by means of Codex or Claude Code, whichever speaks the same language as the program that runs the model.
- Done: If it fits neither of the two, the page says so in a sentence.
- Done: The way to the model is open for one run only, and an old or a missing pass is refused.
- Done: A request for anything but the chosen model is refused.
- Done: No web page can use that way.
- Done: When the run ends, the way is closed.
- Done: The owner has read one page of what was tried and what stays open, and has said yes to turning on agents that work. Without it they stay off.
- Done: All other tests that the plan names for this task pass, too.

### 13/1

- For: The owner sees few settings and can still find each one, with a sentence on what it does.
- Done: Every setting has a place in one table that says whether it shows at first.
- Done: Every setting can be changed, read again and put back to how it was at first.
- Done: A value outside of its limits is refused in words.
- Done: The owner can take every choice, also one that isn't advised.
- Done: No highest number is set by Nonlinear itself.
- Done: Every length of time has "Never" or "For good".
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### 13/1b

- For: The owner finds each setting in one list, understands what it does and can still follow an old link.
- Done: The Mac menu, shortcut and sidebar open Settings. One table supplies the eleven entries, both searches and the addresses.
- Done: Each notification group keeps its three main choices in sight. With the group off they show that they are off and why. The rest are under More options.
- Done: By AI is a section of Permissions with no separate entry. Its old address opens that section.
- Done: Local models stays in the list. Each model running elsewhere says on its own line where it runs and what goes there.
- Done: Crew and Worktrees open in the app. The worktree wait is with the repository and Practice opens from General.
- Done: Each team has seven entries at the left and one Triage switch. Each project has one page with the review choices and a link to change them.
- Done: Every old address opens the right section and every old name works in both searches. Every path in the app and guide exists.
- Done: More options hides no rights, spending, possible loss, weakened protection or current problem.
- Done: The whole list and both searches work by keyboard. The existing tests moved with the controls and the four checks in the plan pass.
- Done: The saved choices and their names in the database are unchanged.

### 13/2

- For: The app gets a signature that every Mac knows, so that it opens without a warning.
- Done: A guide leads the owner through it, one small step after the other, with no name in it.
- Done: The owner has the certificate, and a copy of it in a safe place.
- Done: It is written down what the signed app may do: start other programs, show notices, use the Keychain.
- Done: It is known whether a second signed version keeps what the Mac allowed the first.
- Question 1: Whose name may stand in the signature of the app? Everybody who downloads it can read it.
- Pick: I will look up whether the membership is mine or an organization's
- Choice: My own name is fine
- Choice: An organization's
- Because: It has to be decided before the first download, because a later change makes Macs take it for another app.
- Question 2: When does the signature come?
- Pick: Soon after I begin to use Nonlinear, and before the phone
- Choice: With the first download
- Because: Your Mac ties what you allowed to the signature, and asks again when that changes.

### 13/3

- For: Whoever has nothing but a Mac can open Nonlinear and is told what else would help.
- Done: Opened from the disk image, from Downloads or from a folder where nobody can write, the app says what is so there.
- Done: Without `git`, `gh` or an AI program it opens, and says what works without them.
- Done: The owner has made a second user on this Mac for the tries.

### 13/3b

- For: Agents don't wait half a night because the app crashed while nobody was there.
- Done: It is known from Apple's own pages, and from trying it, how the Mac can start the app again after a crash.
- Done: If it was ended by force, it is there again within ten seconds.
- Done: Quitting it, a new version and a shutdown don't count as a crash.
- Done: After three tries within ten minutes it stays down, says so, and waits for a press.
- Done: Two starts at once give one app.
- Done: An agent or a goal that the owner had stopped stays stopped.
- Done: It can be turned off in Settings > General > When Nonlinear opens.
- Done: One quiet line says when it was gone, and for how long.

### 13/4

- For: A new version is made by one command, and nobody can slip in another one.
- Done: The name of whoever signs stands nowhere but in the signature.
- Done: A file that was built from another state of the code is refused.
- Done: Making a version stops at the first thing that fails, and can be started again.
- Done: Without Apple's own stamp of the time there is no release.
- Done: The owner has made the second key, which proves that an update is real, and keeps it with its password in two places.
- Done: The owner has said yes or no to releases on GitHub that nobody can change later.
- Done: Nothing is published before the owner says so.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Does the name "Nonlinear" stay?
- Pick: Yes, while only people I know use it. Then somebody who knows the law looks
- Choice: Yes, for good
- Choice: No
- Because: Two companies already sell AI software under it, and it is close to "Linear".

### 13/5

- For: Everybody has the newest version when they want it, and nothing is changed behind their back.
- Done: Nonlinear looks for a new version as often as was chosen.
- Done: No page and no agent can start an update.
- Done: An older version is never put in by itself.
- Done: A file with a false signature is refused.
- Done: What is new stands in Settings > General > Setup > New versions, and nothing opens by itself after an update.
- Done: The owner can go back to an older one.
- Done: A backup is made first, and if that fails, it is asked.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: Does Nonlinear look for new versions by itself at first?
- Pick: No, and the setup asks once
- Choice: Yes
- Because: GitHub then sees the internet address of your Mac, as with every page that you open there.

### 13/6

- For: The owner can read whom Nonlinear talks to, and can be rid of it without a trace.
- Done: Every address that the program can reach is on the page, and a new one without a line there fails a test.
- Done: Each button and page that a guide names is there under that name.
- Done: The page lists what Nonlinear has put on this Mac outside of its own folder, each with its place and its size.
- Done: "Take these back" removes only what Nonlinear made itself: its hooks, its command, its login item and its keys.
- Done: What somebody has changed since is named and isn't ticked.
- Done: Issues, files, backups and the folders of accounts stay unless the owner ticks them, and none is ticked at first.
- Done: The page offers to save everything as files before anything goes.
- Done: What is ticked goes to the Mac's trash, and nothing is removed for good.

### 13/7

- For: Whoever finds a mistake can report it in a minute and gives nothing private away.
- Done: The details for a report have versions, numbers and kinds only, and nothing that a person or an agent wrote.
- Done: What more goes along is ticked by the owner, one by one.
- Done: The forms on GitHub say at the top that everybody can read them.
- Done: `SECURITY.md` says how to report a hole.
- Done: The owner has switched on "Private vulnerability reporting" in the repository's settings on GitHub.

### 13/8

- For: Somebody who isn't the owner can download the app, open it and update it.
- Done: It was installed in a second user account from the downloaded file.
- Done: A fresh agent has tried to get a changed app past the update, and to find the signer's name outside of the app.
- Done: The owner has said yes to one page about it. Without that there is no download.
- Done: Somebody else has installed it on their own Mac without help, and each stop is mended.

### 13/8b

- For: The owner has seen each page of the setup before it is built.
- Done: The plan is read against what is built by then. What isn't built has no page.
- Done: Every page of the setup is drawn, light and dark, large and small.
- Done: The owner has said yes to them.

### 13/9

- For: A whole setup counts at once and can be taken back whole.
- Done: All settings are made in one step or none.
- Done: What can't be set is sorted out beforehand and named.
- Done: If a setting has changed meanwhile, it is asked about.
- Done: Taking a setup back leaves what somebody has changed since.
- Done: For what the Mac itself keeps, such as the login item, the Mac is asked how it stands.
- Done: A project that followed the common setting follows it again.
- Done: A setup for two teams is set and taken back as one.
- Done: All other tests that the plan names for this task pass, too.

### 13/10

- For: The owner begins with a setup that somebody has thought through, and can give their own to others.
- Done: A setup that is saved as a file and read again is the same.
- Done: Settings of a team come from the team that was picked and go to those that are ticked.
- Done: Nothing private is in the file.
- Done: A setting that needs the owner's own press is never made by a file.
- Done: Words from a file are shown whole and ticked one by one.
- Done: A setting that this version doesn't know is named, and the rest works.
- Done: A file from a newer version is refused in words.
- Done: All other tests that the plan names for this task pass, too.

### 13/11

- For: The owner tries everything once with made-up agents, and nothing real is touched.
- Done: "Agent one" goes on only after what somebody does, needs no model and no internet, and says "Made up" at each step.
- Done: What it "wants to run" is never run, whichever button is pressed.
- Done: The stop in there ends nothing of the real board.
- Done: Going back to a backup in there leaves the real board exactly as it was.
- Done: "Practice" has a window and data of its own, and the bar says that it is filled with made-up issues.
- Done: Nothing of it is in the real board's numbers, notices, search or export.
- Done: Filling it anew asks first and says what goes.
- Done: All other tests that the plan names for this task pass, too.

### 13/12

- For: Whoever starts for the first time is asked one thing at a time and can stop anywhere.
- Done: The first page asks one question, and "Skip this and start" leads to the board.
- Done: The setup uses the same parts as Settings.
- Done: What is changed here is saved at once and shows in Settings.
- Done: Each chapter can be left for later and opened from the list at the left.
- Done: How much is asked can be changed on every page, and nothing is asked twice.
- Done: What isn't built or isn't there isn't shown.
- Done: After a stop it goes on where it was.
- Done: All other tests that the plan names for this task pass, too.

### 13/12b

- For: The owner sees on one page what is connected and what isn't, and mends it from there.
- Done: Everything that can be connected is a line of its own, and two accounts of one company are two lines.
- Done: A line says "Works" only if it was really looked at just now.
- Done: Looking changes nothing, uses nothing of an AI plan and renews no sign-in.
- Done: If no answer comes, the line says that it can't tell, and when it last worked.
- Done: A look that hangs holds up no other.
- Done: Each line has one button that fits its state.
- Done: Something that the owner set to "never" isn't looked at by itself.
- Done: All other tests that the plan names for this task pass, too.

### 13/12c

- For: The owner's second Mac is set up in a minute, or shows the board of the first.
- Done: A file from the other Mac brings all settings, but no keys and no sign-ins.
- Done: A Mac that is connected shows the other one's board and never mixes it with its own.
- Done: At first it can do what a phone can.
- Done: If the owner allows everything, it can do what the owner can, and the history says from where.
- Done: If the other Mac sleeps or has no internet, the page says so.
- Done: It stands in the other Mac's list of phones as a Mac.
- Done: Setting it up can be stopped and gone on with.
- Done: If it is taken away, what was kept on it is cleared.

### 13/13

- For: Somebody who doesn't want to read settings says what they want, and looks over the result.
- Done: Thirty sentences in plain and in clumsy English gave the settings that a person would expect.
- Done: "Don't merge" and "merge without me" aren't mixed up.
- Done: From the model's answer only what fits is taken, and the rest is named. No answer can break anything.
- Done: What costs money, opens a way in or merges by itself isn't turned on by the model at first, whatever the text says.
- Done: The model gets no names, accounts or issues unless the owner ticks that, and it has no tools.
- Done: The page says how much of the AI plan each try used.
- Done: Everything that it proposes is shown first, and counts only after the owner's press.
- Done: The owner has started the trial with real models, and it is written down how many lines were right.

### 13/13b

- For: Someone who would rather press buttons than describe how they work can choose a setup without using AI.
- Done: Choose for me comes last in the first walk, after AI accounts, GitHub, the team and the first project. It can be skipped and opens again from Settings > General > Setup and the command menu.
- Done: At most five useful questions appear one at a time. Each has two to four answers and Skip.
- Done: The same answers with the same available features give the same one of the six examples and the same individual choices without asking a model.
- Done: The page from Set it up for me shows old and new values by chapter and counts what stays the same before anything changes.
- Done: Each line can be left out. Every proposed change to a manual choice is shown unticked and needs the owner’s tick, even if the choice changed during the preview.
- Done: No answer or blanket approval turns on spending, grants a right or opens a way in. Each such choice is only offered and needs its own yes.
- Done: Take all of it back preserves later edits. The three tests in the plan pass.

### 13/14

- For: Whoever can't see the page, can't use a mouse or has no internet gets through as well.
- Done: The whole setup was done with the keyboard alone, in each of its three ways.
- Done: An agent that got only what VoiceOver reads, and not the picture, has done it, too.
- Done: It works without internet, without an account and without git.
- Done: It works in the smallest window with the widest font.
- Done: It works in light, dark and every theme, and with larger text.
- Done: It works with "Reduce motion" and "Increase contrast".
- Done: The owner has gone through its first three pages with VoiceOver.
- Done: All other tests that the plan names for this task pass, too.

### 13/15

- For: It is seen, and not only hoped, that a new person gets through the setup.
- Done: Three agents that had never seen it went through the setup with the page alone.
- Done: What stopped them is mended, and three new ones went through it.
- Done: The owner went through it alone, from the downloaded file on.
- Done: One real person who had never seen it did the same, and each stop is mended.

### 13/16

- For: The setup is attacked before anybody else uses it.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The owner has read one page about it. Only their yes puts the setup in place of the first start.

### 14/1

- For: The owner has seen how add-ons will look, and what a bad one could do is written down.
- Done: The plan was read against today's code and corrected.
- Done: Each danger is written down with the test that shows what stops it.
- Done: The six trials of the plan were made, and their numbers are written down.
- Done: Every page for add-ons that the plan names is drawn, light and dark, in both sizes.
- Done: The owner has looked at the drawings, has lent an iPhone for its trial and has answered the open questions about add-ons.

### 14/2

- For: Add-ons can put something into the window only where there is a place for them.
- Done: Without an add-on nothing in the window looks different.
- Done: chat.above, chat.line, chat.beside, chat.panel and chat.message each have types for what they receive and return. The old composer slot is gone. A slot alone grants no access to messages.
- Done: The sidebar and Settings can take entries from add-ons.
- Done: A key of an add-on never takes the place of one of the Mac's or of Nonlinear's.
- Done: Marks on issues by add-ons are off until they are turned on.
- Done: Such a mark counts among the at most four quiet marks of a card.
- Done: A tab beside an agent's work is there only if an add-on fills it.
- Done: Web pages and drawings with a script still show as text.
- Done: The names of the events that add-ons hear never change again.

### 14/3

- For: Somebody shares a look, a template or a skill, and it goes in and out without a trace.
- Done: A pack with a false name or a path that leads out of its folder is refused.
- Done: The same content always makes the same file, and a file that would fill the disk when it is opened is stopped.
- Done: From a pack without code only the ticked things are put in.
- Done: Taking an add-on out puts it into the trash, and it can be put back.
- Done: After two crashes in a row Nonlinear starts without add-ons and says so.
- Done: The page "Add-ons" shows what is there, with switches, and can be read in every look.
- Question 1: Where does "Add-ons" stand in the settings?
- Pick: Settings > Tools and skills > Add-ons
- Choice: Somewhere else, which I will name
- Because: There are quiet links to it from the pages where one would look for them.

### 14/4

- For: The owner gives an add-on only what it needs, and sees what that means.
- Done: Every right is explained in plain words.
- Done: An add-on that was given one project sees nothing of the others.
- Done: If a right is unticked, the add-on is told so and goes on without it.
- Done: Full access needs the owner's yes in the app's own pane.
- Done: If a new version wants more, it waits for the owner.
- Done: The owner can untick each right and pick the projects.
- Done: Code by others stays out until the owner has said yes to it.

### 14/5

- For: An add-on can show something of its own and can't reach anything of the owner's by it.
- Done: If no add-on has a page, nothing listens for one.
- Done: Only the files that belong to the add-on are given out.
- Done: When the first one is switched on, open windows load once more.
- Done: Its page gets the look and only the data that it was allowed.
- Done: One sample add-on fills every place in the window.
- Done: The phone shows only an add-on's data and runs none of its code.
- Done: Its page can't reach the owner's key or the internet.
- Done: Its page can't lead the window somewhere else.

### 14/5b

- For: Somebody makes their chats look and help the way they like.
- Done: A small selection of ready pieces can be put into a chat with one press, and taken out again.
- Done: A button made without code belongs to the app and needs no add-on or permissions. Only the owner's click inserts its command in that chat. It never sends or runs the command.
- Done: An agent builds a piece from a description, beside a made-up conversation in which it already stands.
- Done: No piece moves the text field, answers "May I?", switches on "Go ahead" or changes what was said.

### 14/6

- For: An add-on can work in the background, and can't hang, spy or eat up the Mac.
- Done: It hears only of what happens in its projects.
- Done: An add-on that watches agents can stop a step with a reason, and one that hangs or crashes stops nothing.
- Done: One that takes too much memory or time is ended.
- Done: It reaches only the ticked addresses on the internet.
- Done: It gets out of its folder by no link, and can't read files that may hold passwords.
- Done: A tool that it brings rests if its description changes.
- Done: An add-on that brings a service or an AI program needs the owner's yes in the Mac's own window.
- Done: It never sees its own key.
- Question 1: May the license "Apache-2.0 WITH LLVM-exception" go on the list of what may ship?
- Pick: Yes
- Choice: No
- Because: It asks for less than Apache-2.0, which is on the list. Without it add-ons run in the Mac's older fence.
- Question 2: An add-on that watches what agents do has 2 seconds to answer. Can that be changed?
- Pick: No
- Choice: Yes
- Because: An add-on that hangs would hold up every agent, also at night.

### 14/7

- For: The owner says what they would like, and watches it take shape.
- Done: `non addon new` makes a beginning that works, for each kind of add-on.
- Done: `non addon check` finds keys, addresses that weren't named, and a crash when a right is missing.
- Done: `non addon pack` refuses an add-on that failed the check.
- Done: The preview changes with every save, and a new right waits for the owner.

### 14/8

- For: A friend's add-on arrives with a press, and is treated like code by a stranger.
- Done: Before an add-on from GitHub is switched on, the page shows where it comes from and what it wants.
- Done: One that is shared with others is looked through for keys first, and arrives as code from outside.
- Done: In an organization one can be offered to all, and each can turn it off.

### 14/9

- For: Whoever makes something good can offer it, and nobody can change somebody else's.
- Done: As long as the list isn't open to all, only the owner's entries are taken.
- Done: Nobody can change an entry of somebody else, or mark their own as looked at.
- Done: A pull request that changes how the check runs is never let in by itself.
- Done: A maker can take their entry back, and nobody else can.
- Done: If the file isn't the one that the entry names, the check fails.
- Done: A key in the file, or a try to get out of its folder, fails the check.
- Done: An add-on with full access never gets in by itself.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: When does the public list of add-ons open to everybody?
- Pick: Not at first, only my own add-ons
- Choice: As soon as it is there
- Because: It stands in your name, and something bad has to come out of it quickly.

### 14/10

- For: The owner looks for an add-on and has it a moment later, knowing what it may do.
- Done: The list is fetched when the page is opened, and daily only if that was turned on.
- Done: New versions go in as the owner chose, and wait if they want more than before.
- Done: An add-on that turned out bad is switched off by the list of blocked ones.
- Done: Other lists can be added, and the usual one can be taken away.
- Done: A link from the web opens the add-on's page and never installs anything.
- Done: Before an add-on is offered to everybody, it is looked through for keys, and its files are shown.
- Question 1: Do new versions of an add-on with full access go in by themselves?
- Pick: No, I look at each
- Choice: Yes
- Because: Such an add-on can do what you can do.

### 14/11

- For: Add-ons are attacked before the first one by somebody else gets in.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The 11 attacks of the plan's table are tests, with add-ons made to do harm.
- Done: The five points of "It works when" are shown, with numbers.
- Done: The owner has said whether add-ons with code by others may be put in, and whether the list opens.

### 15/1

- For: What Windows does differently is known from trying it, before anything is built on it.
- Done: The questions that need no PC are tried on GitHub's Windows computers.
- Done: The owner has tried the rest on their PC, about two hours in all.
- Done: Each answer says whether it was seen, read or isn't known.
- Done: What failed is corrected in the task that stands on it.
- Question 1: Which Windows does it have to run on?
- Pick: Windows 11, and the last version of Windows 10, on an ordinary PC
- Choice: Windows 11 only
- Because: Microsoft keeps what our window needs up to date on both until at least October 2028.
- Question 2: "Smart App Control" on your PC may block every program without a signature. May it be off while you try?
- Pick: I will look first whether it is on, and turn it on again afterwards
- Choice: No, leave it on
- Because: While it is on, nothing can be tried on that PC. The virus scanner stays on.

### 15/2

- For: Nonlinear finds its folders on both systems, and nobody else on the computer can read them.
- Done: Only two small parts of the code may talk to the system in the unsafe way.
- Done: On the Mac the data folder stays where it was.
- Done: The lock can't be got around by another name of the same folder.
- Done: Only this person can read the data folder.
- Done: The same is true for what lies beside it.
- Done: A test refuses the real data folder, however its name is written.
- Done: A backup gets a name that Windows accepts.
- Done: All other tests that the plan names for this task pass, too.

### 15/3

- For: No file is lost on Windows, where moving one works in another way.
- Done: Moving a file never writes over another one.
- Done: A swap of two folders that is cut off at any step is finished or taken back.
- Done: If such a swap waits to be finished, no empty folder is made in its place.
- Done: A note about a swap that doesn't fit this folder moves nothing.
- Done: If Windows refuses a move, it is tried again, and then everything is as before.
- Done: A second start waits for one that was just ended.
- Done: A sleep of the PC is noticed.
- Done: All other tests that the plan names for this task pass, too.

### 15/4

- For: Agents and their programs run on Windows as they do on the Mac, and none is left behind.
- Done: Ending a program ends everything that it started.
- Done: GitHub's own program is left alone.
- Done: An account isn't removed while somebody signs in with it.
- Done: Settings that a program has changed meanwhile are kept.
- Done: A worktree on a network drive isn't watched, and the page says so.
- Done: If Windows loses news of a change, it is looked at anew.
- Done: A file that grows is read from where it ended.
- Done: All other tests that the plan names for this task pass, too.

### 15/5

- For: A key is as safe on Windows as in the Mac's Keychain.
- Done: A test never touches the real vault of the PC.
- Done: What Windows says when it refuses becomes a sentence.
- Done: A key stays on this PC and isn't sent along with the person's account.
- Done: A file that is opened from Nonlinear has Windows' mark for files from elsewhere.
- Done: A file with a name that Windows forbids can be opened all the same.
- Done: A copy that nobody changed is taken away afterwards.
- Done: All other tests that the plan names for this task pass, too.

### 15/6

- For: An agent on a Windows PC works with Nonlinear in the same way as on a Mac.
- Done: `non run` ends with the same code as the program that it started.
- Done: When the PC shuts down, the program beside an agent hears it and ends well.
- Done: What an agent's program has started goes on without it.
- Done: Nothing from the data folder gets into what it prints.
- Done: A hook starts without a window or a shell in between.
- Done: A word with special signs arrives as it was meant.
- Done: The owner has used the board in the browser on their PC for about an hour, and an agent there has claimed an issue.
- Done: All other tests that the plan names for this task pass, too.

### 15/7

- For: Whoever uses Windows finds the keys and words that they are used to.
- Done: Ctrl does on Windows what ⌘ does on the Mac.
- Done: Alt with an arrow goes back and forward.
- Done: Shift, Alt and an arrow move a card.
- Done: Ctrl with a press chooses another line and opens no menu.
- Done: AltGr, which many keyboards need for letters, sets off nothing.
- Done: Every screen takes its keys from one list.
- Done: No sentence on Windows speaks of a Mac.

### 15/8

- For: A mistake that shows only on Windows is found before it is merged.
- Done: Every Rust test runs on Windows with each pull request, or is named as one that can't.
- Done: A program with an address that isn't on the list fails the check there, too.
- Done: A pull request waits no longer than today for its last check.

### 15/9

- For: Nonlinear is a real app on Windows, as safe and as quick as on the Mac.
- Done: All windows are made in one place, and each has what it needs.
- Done: No web page can call the app.
- Done: No page in the app can reach another computer.
- Done: A window that is hidden goes on.
- Done: Ten windows each hear of a change.
- Done: Taking the app off the PC leaves the owner's data.
- Done: An app without `non` in it can't be built.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May the first version for Windows be without a signature?
- Pick: Yes, for me and people who know the warning
- Choice: No, wait for a signature
- Because: Windows warns at the first start. SignPath Foundation signs open projects for nothing, which can come before strangers get it.
- Question 2: Do you try Nonlinear in the browser on Windows before the app is built?
- Pick: Yes, about an hour
- Choice: No
- Because: What goes wrong with disks, keys and AI programs shows there first.

### 15/10

- For: Nonlinear is used for real on a Windows PC before anybody is told that it runs there.
- Done: The long proofs with hard stops pass on Windows, and once more on the PC with its virus scanner on.
- Done: A fresh agent has attacked it as a second person on the same PC.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has gone through the plan's list on the PC: first start, tray, keys, files, going back, AI programs, sleep, notices, shutdown.
- Done: Taking the app away leaves the owner's data where it was.

### tools/1

- For: It is known which tools each of the owner's AI accounts already has.
- Done: The plan was read against today's code and corrected.
- Done: The owner has started the script that only looks at their accounts, and what it found is written down without names.
- Done: The pages that were added to the plan on 29 December are drawn.
- Done: The owner has said yes or no to each group of drawings.

### tools/2

- For: The owner sees which account lacks a tool that another one has.
- Done: A service that has three names is one row.
- Done: The same name with another address is two rows and a question whether they are the same.
- Done: The same package with other settings is two rows and a question, too.
- Done: The owner's answer is kept and can be changed.
- Done: The same package counts as one in any version.
- Done: Tools that one program reads from another one's settings aren't counted twice.
- Done: "Not known" never counts as missing.
- Done: All other tests that the plan names for this task pass, too.

### tools/3

- For: Nonlinear finds out what is there without changing or starting anything unasked.
- Done: Only those places are read that the plan names.
- Done: Opening the page starts no tool.
- Done: "Check now" says beforehand that tools may start.
- Done: Each form of list that the owner's accounts showed can be read.
- Done: A list that can't be read says "Not known".
- Done: Files with sign-ins are never opened.
- Done: Nothing is written into an account's folder.
- Done: All other tests that the plan names for this task pass, too.

### tools/4

- For: The owner knows at a glance what is missing where, and what they have to do about it.
- Done: Each tool and skill is one row with a sentence on what it does.
- Done: Opened, it has a line for each account that says what is missing and why.
- Done: "Check now" says what it does.
- Done: What the owner has to do something about stands first.
- Done: "Are these the same?" has two buttons.
- Done: The name of a tool that somebody else wrote is shown as plain text.
- Done: Without an account the page has one sentence and the way to add one.
- Done: All other tests that the plan names for this task pass, too.

### tools/5

- For: Before Nonlinear hands on tools, it is written down how a bad one could do harm.
- Done: Each danger is written down with the test that shows what stops it.
- Done: The license of every new package was looked up and may ship.
- Done: Tools of our own on this Mac and behind a made-up address were tried, and the results are written down.
- Done: The owner has said yes to at most three short messages for each AI program, and what those showed is written down.
- Done: The owner has read the first page.

### tools/6

- For: The owner decides once what agents may do with a tool, and each call is held against that.
- Done: The shared “For” picker is used for rights to a tool and its actions.
- Done: A new tool is for all projects at first.
- Done: A tool that was taken from a project isn't there for its agents.
- Done: If several settings speak about a call, all of them have to allow it.
- Done: An action that is new counts as one that can change things, whatever it says of itself.
- Done: If the description of an action changes by a single letter, that action rests, and the others go on.
- Done: An action that only reads goes at once and is in the history.
- Done: An action that changes something asks first, and nothing is sent until then.
- Done: All other tests that the plan names for this task pass, too.

### tools/7

- For: Many agents use one tool at the same time without starting it ten times or mixing up answers.
- Done: Ten agents share one connection to a tool, and each gets its own answers.
- Done: If an answer takes longer than 45 seconds, the agent goes on and gets it later.
- Done: What is longer than 50 KB is put into a file for that agent.
- Done: An answer over 20 MB is ended, and the agent is told.
- Done: An answer that isn't whole always says so.
- Done: Every line that comes from outside is quoted and marked.
- Done: Addresses in an answer are fetched only if the owner chose that.
- Done: All other tests that the plan names for this task pass, too.

### tools/8

- For: The owner signs in to a service once, and all their agents can use it without ever seeing the key.
- Done: Signing in works from beginning to end with a made-up service.
- Done: The answer is taken once, only on this Mac and only for 10 minutes.
- Done: An answer from somebody else than the service is refused.
- Done: Nonlinear asks the service only for the rights that it needs.
- Done: If ten calls find the sign-in run out, it is renewed once.
- Done: A key that the owner types is in no file, log or answer.
- Done: The owner has signed in once to a real service that has nothing private in it.
- Done: All other tests that the plan names for this task pass, too.

### tools/9

- For: An agent finds the owner's tools beside Nonlinear's own, and isn't buried under two hundred of them.
- Done: The tool list matches the kind of chat and stays unchanged when there are no outside tools. A talk-only chat gets no canvas, code notes or proof tools. The chat gives the count and a way to find every deferred tool through the program’s search or `find_tool`.
- Done: A test checks the full set of Nonlinear’s tools against 22,126 characters for names, descriptions and forms and 508 for instructions, without shortening them.
- Done: The list of tools stays the same from the start of a run to its end.
- Done: By default up to 20 tools are described at the start. The other choices are five or all. Above the selected limit one command finds a tool and one uses it.
- Done: A program that sorts many tools by itself gets all of them by name.
- Done: If a tool of the account was left out, the one from Nonlinear is there in its place.
- Done: Two tools with the same name get a number each. No tool can have the name of one of Nonlinear's own.
- Done: All other tests that the plan names for this task pass, too.

### tools/10

- For: The owner sees what a tool is and what it could do before any agent gets it.
- Done: Adding a tool shows who made it, from where it comes, its whole address or command, its version and what it gets.
- Done: A tool that runs on this Mac says above the button that it can do there what the owner can.
- Done: Actions that only read are ticked, and those that can change things are not.
- Done: If nobody here has checked a tool, the page says so beside those that claim to only read.
- Done: Until the owner has pressed here, no action may be done without a question.
- Done: A description that speaks of other tools, files or keys has a warning.
- Done: The page says what the sign-in can see, and one press narrows it to some projects.
- Done: All other tests that the plan names for this task pass, too.

### tools/11

- For: An agent that Nonlinear starts can do what it can in the company's own app.
- Done: If nothing was left out, an agent starts just as before.
- Done: A service that comes through Nonlinear is there once and not twice.
- Done: "Use the account's own here" turns that round.
- Done: Only what was named is left out.
- Done: What can't be left out is there twice, and the page says so.
- Done: If fewer tools are there than expected, the page and the run say so.
- Done: If there are more, they are shown and the run goes on.
- Done: All other tests that the plan names for this task pass, too.

### tools/12

- For: The owner connects a service one time, or is led through each account where that isn't possible.
- Done: The shared “For” picker is used to choose who may use a connected tool.
- Done: Before anything begins, the page says which ways there are for this service and what the sign-in can reach.
- Done: The way account by account shows one after the other, says what to do, and looks again after each.
- Done: If it doesn't work on an account, the page says why.
- Done: For GitHub the page begins with the sign-in that this Mac has already.
- Done: "All projects" has a sentence, and one press narrows it.
- Done: The page says what each action does, and when and by whom it was last used.
- Done: "Off" and "Take it away" say what follows from them.
- Done: All other tests that the plan names for this task pass, too.

### tools/12b

- For: One sees at a chat what its agent can use, and changes it there.
- Done: The shared “For” picker is used for tools, skills and plug-ins, including choices by AI.
- Done: Tools, skills and plug-ins go by one rule, for all, a team, a project, an agent or a chat, and the nearest counts.
- Done: The line under a chat says how many there are, and a press opens them with switches.
- Done: An expanded group includes every item and ends with "Show fewer". The list scrolls by keyboard, and the group stays open in this chat until collapsed.
- Done: If tools load only at startup, the next message waits while the program restarts between messages and shows "Restarting with your new tools…". No message goes out with a tool shown as off.
- Done: Nothing in the owner's own files changes, and what can't be switched for one chat says so.

### tools/13

- For: Tools from outside are attacked before the owner's agents get them.
- Done: A fresh agent has attacked it as a tool, as a sign-in page and as an agent without the right.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: Of 1,000 calls with 50 hard stops, each that changes something was done once or says that it isn't known.
- Done: One real service that only reads was used on two accounts for a day.
- Done: The owner has read one page about it, and only their yes turns it on.

### tools/13b

- For: An agent can do something in an app where the owner is signed in, if the owner allows that for this account.
- Done: With "Ask me each time" each use is a question of its own.
- Done: With "Yes" it goes on and is in the history.
- Done: A yes never covers an address that doesn't belong to that app.
- Done: What an agent wants to send is kept in no database.
- Done: The owner has made the trial with a small program, one press for each line, and what it showed is written down.
- Done: The owner has read one page of what was tried and what stays open, and has said yes to turning it on. Without it, it stays off.
- Done: Only the owner can say yes, and only in the app's own pane or the Mac's own window.
- Done: All other tests that the plan names for this task pass, too.

### tools/14

- For: A guide that works in one AI program is there for all of them.
- Done: Every rule of the open form for skills is checked, and one that is broken is named in words.
- Done: What a skill would do by itself, such as a command in its text, is found and listed.
- Done: A link that leads out of its folder, and a very big folder, are named and come in only if the owner wants it.
- Done: Nothing in a skill is run or fetched when it is brought in.
- Done: The copy in Nonlinear stays as it is when the first folder changes, and a newer one is offered with what is different.
- Done: The same skill from two accounts is there once.
- Done: A key that stands in a skill's text can be taken out, and is then in the Keychain only.
- Done: All other tests that the plan names for this task pass, too.

### tools/15

- For: An agent gets the two guides that help with this issue, and not three hundred.
- Done: A skill that is set to "Always" comes first and is always given.
- Done: "All" really means all.
- Done: A skill that the program already has isn't given a second time.
- Done: If none fits, none is given.
- Done: A skill for certain files is given when the issue is about such files.
- Done: A skill is found by what its description says, and not by a single common word.
- Done: A skill set to "Only when I say so" is never given and never found by an agent.
- Done: All other tests that the plan names for this task pass, too.

### tools/16

- For: The owner sees which guides agents really use.
- Done: At most eight skills are named at first, or as many as are set, and an agent is told if there are more.
- Done: An agent that opens one reads above it that it can't give any rights.
- Done: A skill for another project can't be found or opened.
- Done: A skill's files are there for that run only and can't be changed.
- Done: A script in a skill asks like any other command.
- Done: If something in a skill doesn't work here, the answer says so.
- Done: Opening a skill twice counts once.
- Done: All other tests that the plan names for this task pass, too.

### tools/17

- For: The owner decides which guides agents get, and sees which are worth keeping.
- Done: The shared “For” picker is used for skills given to selected agents.
- Done: One sentence says why agents get only what fits.
- Done: Each skill shows what it is for, where it came from, and how often it was given and opened.
- Done: All skills of the accounts can be brought in with one press, or some of them.
- Done: Those with something odd in them stand first, and each can be read before the button.
- Done: How many are given at most can be set, and the page says what that costs.
- Done: If there is a newer one, the page shows what is different.
- Done: An issue shows its skills in one quiet line.
- Done: All other tests that the plan names for this task pass, too.

### tools/18

- For: The owner hears of a tool that would really help, and nobody sells them anything.
- Done: Each suggestion has a reason that comes from this Mac.
- Done: Nothing is suggested that is there already.
- Done: "Not for me" is remembered.
- Done: Each entry says when it was last looked at.
- Done: The public list of tools is asked only if that is switched on.
- Done: Nothing goes to the internet before a press.
- Done: A press opens the page on which the tool is added, and adds nothing by itself.
- Done: All other tests that the plan names for this task pass, too.

### tools/18b

- For: Somebody finds a tool, a skill or a plug-in and sets it up without looking through four places.
- Done: The shared “For” picker is used for where a newly installed tool, skill or plug-in is used.
- Done: One page shows what the companies' lists and our own have, and says who looked at each thing.
- Done: Each entry says before the press for which AIs it works and what is left to do by hand.
- Done: With gh signed in, GitHub says "Already set up" without asking for a key. A service that still needs a key says "Needs a key".
- Done: A tool on the internet is signed in to once, for every AI.
- Done: The open registry is asked only if the owner switched it on.

### tools/19

- For: Skills are attacked, and it is counted whether they help.
- Done: A fresh agent has written skills that try to do harm, and what it found is mended or written down.
- Done: For 20 real pieces of work it is written down which skills were given, opened and missing.
- Done: The rows for this in `docs/linear-parity.md` say what is done.

### keys/1

- For: The owner has seen each page for keys and the cloud before it is built.
- Done: The pages for runs in the cloud are drawn: before the first one, while one runs, asleep, done, and what is left there.
- Done: A key at an address that nobody knows is drawn, too.
- Done: The owner has said yes to them.

### keys/2

- For: It is known that each AI program works when its costs are counted on the way.
- Done: The plan was read against today's code and corrected.
- Done: Small stand-ins answer like each company, and it is written down what each program asks them.
- Done: The owner has started each program once with a made-up key and a stand-in, so that nothing could be spent.
- Done: It is written down whether the Mac asks again about a key after Nonlinear was built anew.

### keys/3

- For: Before the owner puts in a key that costs money, it is written down who could get at it.
- Done: Each danger is written down with the test that shows what stops it.
- Done: An agent of another family of models, which reads only this page, has named what is missing.
- Done: The owner has read the first page.
- Done: `AGENTS.md` says when something may cost money, in the owner's words, before any code touches a key.

### keys/4

- For: A limit in dollars holds, also with ten agents at once, and whoever wants none has none.
- Done: "No limit" is an answer, and a limit that was never set is asked for.
- Done: Without a limit nothing is ever refused.
- Done: Everything that is spent is counted.
- Done: Fifty requests at once never pass a limit that has to hold exactly.
- Done: A limit that may be passed by a little is passed at most by what is under way.
- Done: The limits for the day, the month, the issue, the tests and all keys each hold by themselves.
- Done: What a company doesn't tell is counted and shown as unknown, and never guessed.
- Done: All other tests that the plan names for this task pass, too.

### keys/5

- For: The owner gives a key once and never sees it anywhere again.
- Done: Spaces around a key are taken off, and one in the middle is called a mistake.
- Done: A key of another company is named as such.
- Done: No key is ever tried at a second company.
- Done: Each company is asked in its own way whether the key is good, and "works" is said only if the answer shows it.
- Done: "Canceled" and "no internet" are told apart.
- Done: Neither a page, a command nor an agent can give or get a key.
- Done: Stopped at any step, the key is there whole or not at all.
- Done: All other tests that the plan names for this task pass, too.

### keys/6

- For: What an agent spends is known at once, and not only at the end of the month.
- Done: Every kind of request to every company is counted in the right way.
- Done: The same tokens cost the same, whichever way they were asked for.
- Done: A kind of request that isn't known is always noticed.
- Done: Without a limit it is let through, counted and named.
- Done: With "Hold it exactly" it waits until the owner says "Let it through".
- Done: A key never shows up in a table or on a page.
- Done: The count is right also when an answer comes piece by piece.
- Done: All other tests that the plan names for this task pass, too.

### keys/6b

- For: The owner tries what they are building with a real model, and no agent gets to see the key.
- Done: A program that uses one of the usual libraries reaches the company through Nonlinear and gets its answer.
- Done: The pass for tests can't be used for an agent's own work, nor the other way round.
- Done: A real key that lies in the shell is replaced and not used.
- Done: If a program asks somewhere else, the page says so and how to change that.
- Done: A project that hasn't turned this on starts nothing and says who can.
- Done: The limit for tests stops the tests, and not the agent.
- Done: A long test keeps its pass, and one that was stopped loses it within a second.
- Done: All other tests that the plan names for this task pass, too.

### keys/7

- For: On a key an agent has the same tools and the same say as on a plan.
- Done: The key itself is never within reach of the program.
- Done: Claude Code, Codex, Grok and Kimi get even the pass for their run only when they ask for it.
- Done: `non pass` prints the pass of its own run and nothing else.
- Done: If Claude Code says that it uses another key, the run ends before its first step.
- Done: The same program starts on a plan and on a key in the same way, but for its address, its pass and a folder of its own.
- Done: It has the same tools, the same modes and the same length for an answer.
- Done: Each kind of work was done once on a key.
- Done: All other tests that the plan names for this task pass, too.

### keys/8

- For: The owner decides which work may cost money, and plans aren't used for it by mistake.
- Done: An issue that is only for a key isn't offered to agents on a plan.
- Done: If an agent on a plan claims it, that is refused with the reason.
- Done: An agent on another key is refused, too.
- Done: No agent can set, change or clear that.
- Done: Only where the owner has turned it on may an agent choose the key for an issue.
- Done: That counts for this key and this project only.
- Done: A sub-issue that an agent makes stays on the plan.
- Done: All other tests that the plan names for this task pass, too.

### keys/9

- For: The owner puts in a key, says how much it may cost, and sees each day what it did cost.
- Done: UsageDollars shows Spent with keys and the estimated part separately from At API prices for the same saved period and comparison. Counted and estimated charges add up. A key chat counts once and plan comparisons never affect bills, bars or limits.
- Done: Each company has a guide, and each step that can go wrong says what to do.
- Done: Without a key there is one line about it on the page of the accounts, and nothing anywhere else.
- Done: "Put the key in…" opens the app's own field, and the page has none.
- Done: If a limit was changed in another window, the page shows it before saving.
- Done: The field for the month has a proposal, and "No limit" is one press beside it.
- Done: What was spent today and this month stands at each key.
- Done: Raising a limit or taking it away is confirmed in the Mac's own small window.
- Done: All other tests that the plan names for this task pass, too.

### keys/10

- For: The first real dollar is spent only after the counting was tried for a whole made-up month.
- Done: A made-up month with six agents on three keys, 5,000 requests and 200 hard stops ends with the right number on every page.
- Done: A fresh agent has tried to read a key and to spend beyond a limit, on a made-up key.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has read one page about it, and then put in the first key.
- Done: The first real run used a free model, and the second had a limit of $2.

### keys/11

- For: It is known what one run in a company's cloud does and costs before more is built.
- Done: The companies' own pages were read again, and what they say is written down.
- Done: The owner has made one try at Anthropic with an empty repository and a limit of one dollar, and what it showed is written down.
- Done: The dangers of such runs are written down, and an agent of another family of models has named what is missing.

### keys/12

- For: A run in the cloud holds its issue and counts its dollars like one on this Mac.
- Done: Without a limit nothing is held back for the run.
- Done: With one, its budget is held from the start to the end, and counts for the month in which it began.
- Done: It keeps its issue as long as the company says that it works, also while the Mac sleeps.
- Done: News that arrive twice change nothing.
- Done: In whatever order news arrive, state and dollars come out the same.
- Done: Two starts for one issue at the same moment make one run.
- Done: After a hard stop at the start the run is found again, or is said to be lost.
- Done: All other tests that the plan names for this task pass, too.

### keys/13

- For: An agent on somebody else's computer can't change the main branch by surprise.
- Done: The main branch counts as protected only if GitHub's rules ask for a pull request there and the owner can't get around them.
- Done: If it isn't protected, a run starts only where the project allows that, and the page and the issue say what the agent could do.
- Done: No agent can change that choice.
- Done: If the token can do more than read and write this one repository, the page says what.
- Done: A token without an end, or with one that is far away, gets a word and still works.
- Done: Work that isn't on GitHub yet is named, because the cloud wouldn't have it.
- Done: Only the branch of this run is fetched, and it becomes one pull request.
- Done: Nothing from that branch is run on this Mac.

### keys/14

- For: Work goes on while the Mac sleeps, and stays inside its budget.
- Done: The budget is taken from the smallest of the limits that are left, and the page says if that is little.
- Done: Without a limit there is no budget, and what it has cost shows while it works.
- Done: What is sent along has no path of this Mac, no other issue and nothing private.
- Done: After a day of sleep all news arrive once and in order.
- Done: If the budget is reached, "Allow more…" raises it.
- Done: The page says before the start by how much a limit can be passed.
- Done: What it cost is the company's own number, and what isn't used is free again.
- Done: All other tests that the plan names for this task pass, too.

### keys/15

- For: The owner follows an agent in the cloud on the same pages as all others.
- Done: "In the cloud" stands beside "On this Mac" when an agent is started for an issue.
- Done: The first time for each repository and company the page says what leaves the Mac, and asks.
- Done: If something isn't ready, the one next step is named.
- Done: The issue shows since when it runs in the cloud, what it cost, and its last words.
- Done: After a sleep one line says what happened.
- Done: Its question stands in "Waiting on you", and the answer reaches it.
- Done: What is still kept at the company is listed, with "Remove there".
- Done: All other tests that the plan names for this task pass, too.

### keys/16

- For: The owner can choose between clouds, and each one offered was really tried.
- Done: The owner has tried the clouds of OpenAI and Google once each, and what they showed is written down.
- Done: Each one that passed can be chosen, with a budget that holds.
- Done: One that didn't pass isn't offered, and the page says why.

### keys/17

- For: Runs in the cloud are attacked before the owner uses them for real work.
- Done: A fresh agent has played the agent in the cloud and tried to change another repository, get at the key and make the Mac run something.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has read one page about it, and has said yes or no.

### openrouter/1

- For: The owner has seen each page for OpenRouter before it is built.
- Done: The page "More hosts" is drawn, or it is said which drawing stands for it.
- Done: Whatever changed in the plan since the drawings is drawn, too.
- Done: The owner has said yes to it.

### openrouter/2

- For: The owner signs in with one press and gets hundreds of models.
- Done: The whole way works with a program that stands in for OpenRouter.
- Done: No answer, a late one, a wrong one and one from another page each end in a plain sentence.
- Done: "No" pressed at OpenRouter ends it without an account.
- Done: The key is in no address, log, answer or error.
- Done: The way back into Nonlinear is open only while it waits.
- Done: If the sign-in breaks off after a key was made at OpenRouter, the page says that one may be left there, under which name, and leads there.
- Done: All other tests that the plan names for this task pass, too.

### openrouter/3

- For: Among four hundred models the owner finds the right one and knows what it costs.
- Done: With 400 models the page appears within 200 ms. Search by name, maker or ability works with several filters, including Any price, and sorting by price.
- Done: A star stays if a model gets another name, and one that is gone says so.
- Done: Chat, agent and orchestrator forms, reviewers, Who does what, ways of working and helpers share one price component and `formatModelPrice` for every service and key. The list shows its date and refreshes prices with it.
- Done: A single heading explains prices per million tokens. Rows show input and output prices on the right, including “from” for OpenRouter. The highlighted model shows the cost in pages, even for very small prices. After ten reviews the average cost appears.
- Done: Positive rates below one cent show their exact value, such as $0.0001. Free, included, router and unreported prices are distinct. Missing details say so. Unknown prices and routers never count as free.
- Done: One model link follows the list and appears on right-click and in the full list’s row menus. Tab reaches it, arrows skip it and the browser opens without choosing, closing, scrolling or changing the search or highlight.
- Done: OpenRouter links encode each segment of a listed ID, including model suffixes. Typed names and services without known model pages have no link.
- Done: All other tests that the plan names for this task pass, too.

### openrouter/4

- For: The owner talks with a model that they have no plan for, and pays nothing or what they said.
- Done: A chat works with a free model and with one that costs.
- Done: What a chat has cost stands beside it.
- Done: Every message goes only to hosts that the owner chose, and otherwise isn't sent and says why.
- Done: A limit that is reached stops a chat just as it stops an agent.
- Done: Several chats and agents at once are counted together.
- Done: Each reason for a refusal is said in its own words, with what can be done.
- Done: "Too much at once" isn't mistaken for "used up", and "Stop" ends the waiting.
- Done: All other tests that the plan names for this task pass, too.

### openrouter/5

- For: An agent does real work with a model from OpenRouter.
- Done: Codex works with models from OpenRouter, and their list is there.
- Done: Only models that can use tools are offered for it, and the others say why.
- Done: Claude Code can be chosen as well.
- Done: What each answer cost is OpenRouter's own number.
- Done: Until that number is there, the cost counts as estimated.
- Done: If a limit is reached, the page says whether it is OpenRouter's or the owner's own.
- Done: The choice of hosts holds for agents, too.
- Done: All other tests that the plan names for this task pass, too.
- Question 1: May agents pick up free models by themselves?
- Pick: Yes, for small chores and questions, and the issue says so
- Choice: For everything
- Choice: No
- Because: They cost nothing, and are weaker and slower.

### openrouter/6

- For: The owner uses a service that nobody here has heard of.
- Done: A service that speaks any of the three usual forms can be added.
- Done: Its address works with and without its last part.
- Done: A service without a list of models can be used.
- Done: A key goes only to the addresses of its own service.
- Done: Chats, agents and limits work with it.
- Done: The owner can type its price, and without one a limit asks once.
- Done: An AI program that Nonlinear doesn't know can be added by its command, and the page says that nobody has tried it.
- Done: All other tests that the plan names for this task pass, too.

### openrouter/7

- For: OpenRouter is attacked and used with a free model before anything costs money.
- Done: A fresh agent has tried to get the key during the sign-in and to send a private project to a host against the choice.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has signed in once, talked with a free model, made an agent of it and let it do one small issue.
- Done: It is written down what it cost, which should be nothing.

### programs/2

- For: Adding one more AI program means adding one row, and nothing else can be forgotten.
- Done: Accounts, hooks and limits that were saved before are all read as they were.
- Done: Every program has a name and a command of its own.
- Done: For every program the variables that would cost money are taken out before it starts.
- Done: No other place in the code speaks of a program by name, but for a short list of files.
- Done: What the owner sees is the same as before.
- Done: The script that signs in starts exactly as before.
- Done: A program that nobody has tried says that it may do everything.
- Done: All other tests that the plan names for this task pass, too.

### programs/3

- For: The owner knows where an AI company could close their account, and decides for themselves.
- Done: The shared “For” picker is used for quiet hours for agents, alongside account and goal choices.
- Done: A program that may do everything says so at its account and in a chat.
- Done: A program that was seen to work with limits doesn't say it.
- Done: No agent rests at night unless the owner turns on "Quiet hours".
- Done: "Quiet hours" hold back only what begins by itself, and waiting work says when it goes on.
- Done: Where a company's rule puts an account at risk, there is an advised choice and a sentence, and nowhere else.
- Done: An old backup gives no right back.
- Done: The owner has said yes or no to what is set at first for each account.
- Done: All other tests that the plan names for this task pass, too.

### programs/3b

- For: An agent doesn't have to stop because a sign-in ran out, if the owner allows it to renew one.
- Done: Nothing begins before the program itself says that it is signed out.
- Done: "Ask me each time" asks once, "No" waits and says so, and "Yes" goes on without a question.
- Done: A yes for one account counts for no other, and no agent can give it.
- Done: After an old backup was put back it is "Ask me each time" again.
- Done: If a password or a code is asked for, nothing is typed, and the owner is told.
- Done: If another account is signed in in the browser, it is ended again.
- Done: The owner has tried it with each account that they have, and what each company asked is written down.
- Done: All other tests that the plan names for this task pass, too.

### programs/4

- For: The owner's plan at Kimi works for their agents like the others.
- Done: Every answer of the program is understood: signed in, signed out, not there, and one that hangs.
- Done: It is started with its own folder, and nothing else of Nonlinear's goes along.
- Done: The variables that would cost money are taken out before it starts.
- Done: Hooks go into its settings beside what is there, and come out again without a trace.
- Done: A settings file that can't be read is left alone, and the page says so.
- Done: The hook hears a start, a tool, a stop and an end, and never holds the program up.
- Done: The owner has tried it with a real account, or has said that they have none.
- Question 1: Which AI program is tried first with a real account? Buy nothing for it.
- Pick: OpenRouter with a free model, then whichever I have already
- Choice: Kimi
- Choice: Grok
- Choice: Muse
- Because: It costs nothing and needs only a sign-in.

### programs/5

- For: The owner's plan at xAI works for their agents like the others.
- Done: Every answer of the program is understood: signed in, signed out, not there, and one that hangs.
- Done: It is started with its own folder, and nothing else of Nonlinear's goes along.
- Done: The variables that would cost money are taken out before it starts.
- Done: Hooks go into its settings beside what is there, and come out again without a trace.
- Done: A settings file that can't be read is left alone, and the page says so.
- Done: The hook hears a start, a tool, a stop and an end, and never holds the program up.
- Done: The owner has tried it with a real account, or has said that they have none.

### programs/6

- For: The owner's plan for Muse Code works for their agents like the others, with one account.
- Done: Every answer of the program is understood: signed in, signed out, not there, and one that hangs.
- Done: The page offers one account, because the program can't keep two apart.
- Done: The variables that would cost money are taken out before it starts.
- Done: Hooks go into its settings beside what is there, and come out again without a trace.
- Done: A settings file that can't be read is left alone, and the page says so.
- Done: The hook hears a start, a tool, a stop and an end, and never holds the program up.
- Done: The owner has tried it with a real account, or has said that they have none.

### programs/7

- For: A GLM plan works in Codex as well, and nobody pays by mistake because they took the wrong key.
- Done: An account from before works as it did, in Claude Code.
- Done: A new one can be used in Codex or in Claude Code, and the page says what differs.
- Done: The address and the settings are those that Z.ai's own page names.
- Done: The key of a new account is in the Keychain only.
- Done: What Z.ai says about older keys and about its paid credits stands where the key is spoken of.
- Done: "API key" leads to the page for keys, because that is another kind of key.
- Done: The owner has sent one message with GLM in Codex and one in Claude Code, and the page says what is left of the plan, or "Not known".

### programs/8

- For: The owner's agents work with DeepSeek, which has no plan and is paid by use.
- Done: The page offers no sign-in, because DeepSeek has none, and asks for a key.
- Done: One of three programs can be chosen, and the page says what differs: Codex, Claude Code or DeepSeek's own.
- Done: Whichever is chosen, every request goes through the counting of what it costs.
- Done: Codex and Claude Code get their pass only when they ask for it.
- Done: DeepSeek's own program works in a folder of its own and asks before it runs a command.
- Done: It sends no numbers about its use to its maker.
- Done: The owner has made the trial with a real key and the least that DeepSeek lets one pay in, and what it showed is written down.
- Done: All other tests that the plan names for this task pass, too.

### programs/8b

- For: Whoever pays for ChatGPT can use that plan here without any other program.
- Done: Signing in works as OpenAI's pages describe it, and only this Mac gets the answer.
- Done: No answer, two answers and a wrong one are each explained in words.
- Done: If somebody presses "No" there, no account is made, and the page says so.
- Done: The sign-in is in no address, log, page or backup.
- Done: 50 requests at once renew it once.
- Done: After a hard stop during a renewal the page says "Sign in again".
- Done: The owner has tried it with one sign-in and one short answer before anything was built.
- Done: All other tests that the plan names for this task pass, too.

### programs/9

- For: Each new AI program is attacked and tried before the page says that it works.
- Done: A fresh agent has tried to make a run on a plan use a key, and to get a sign-in or an address into a page or a log.
- Done: With three programs that hang, the page of the accounts still answers within 4 seconds.
- Done: The owner has read one page that says which programs were tried with a real account, and when.
- Done: What wasn't tried says "Not tried yet" and can be used.

### programs/10

- For: The owner hears in time that an AI account or a key runs low, and not only once the work stops.
- Done: At each account and key, and for all of them, the owner sets at which share or amount they are told. More than one number is possible.
- Done: A plan goes by percent, a key or credit by what is left, by what was spent this month or by its limit, in the currency that the company reports.
- Done: Each number rings once until the allowance starts anew, also after a restart, in the Inbox and as a Mac notification that can be turned off.
- Done: If wanted, a notice comes when an account is full again, or when much is left shortly before it starts anew.
- Done: What a program doesn't report never rings, and the window says so.
- Done: The share of a limit at which an agent is told to save its work is a number of the owner's.

### runs/1b

- For: A change reaches phones and people within a second, also when it goes over Cloudflare.
- Done: A change is written once, however many read it.
- Done: Whoever was away gets exactly what they missed.
- Done: Whoever came later gets what is theirs from that moment on.
- Done: If somebody is taken out, their open line ends within a second.
- Done: One line is enough for all that a device follows.
- Done: A live room keeps nothing, and passes each message on once, in one order.
- Done: All of this works in the online copy at Cloudflare, too, and not only in the program for one's own server.
- Done: All other tests that the plan names for this task pass, too.

### runs/2

- For: Everybody can see what would stop if the makers of Nonlinear stopped, and change it.
- Done: "What hangs on the makers" stands in Settings > General > Setup > New versions, made from the same list as `docs/hosting.md`.
- Done: Each line says who asks, when, what goes along and how to change it.
- Done: A test fails if an address is on the page and not in the list, or the other way round.

### runs/3

- For: It is known how each way to the phone really behaves before it is offered.
- Done: Each question of the plan's table has an answer that was seen, for Supabase, Tailscale, an own server and a second place for the phone's app.
- Done: The owner has said yes or no to the tries that need an iPhone or an account, and those with a yes were made with made-up words.
- Done: Where something doesn't work, the plan has the other way in its place.

### runs/4

- For: The owner puts their own copy up at Cloudflare without typing a command.
- Done: The key that is used for it is in no log, file, answer or backup.
- Done: The key is gone after the last step, also if one fails.
- Done: If a step fails, the next try goes on from there.
- Done: Other programs in the same account are named first and never touched.
- Done: What is put up is exactly what the command would have put up.
- Done: A new version goes the same way and asks for a new key.
- Done: The owner has tried it once with an empty account.
- Done: All other tests that the plan names for this task pass, too.

### runs/4b

- For: Whoever uses Supabase already can use it for the phone, too.
- Done: Nobody can read or change its tables directly.
- Done: A device reaches its own place and no other.
- Done: A device that was taken away is refused at its next call.
- Done: A wrong key and a place that isn't there get the same answer.
- Done: Pasting the text for the setup twice changes nothing, and a newer one keeps all messages.
- Done: The text for taking it away takes only what is Nonlinear's.
- Done: A gap that a break has left is filled again.
- Done: All other tests that the plan names for this task pass, too.

### runs/4c

- For: Over Supabase a change shows at once and not only with the next look.
- Done: A room whose name isn't known to the home can't be joined.
- Done: Nobody can list the names of rooms.
- Done: If somebody is taken out, the others are in a new room within 5 seconds, and nothing from there reaches the old one.
- Done: The page says "Being taken out" until every device has answered.
- Done: If a line goes on sending into the old room, the page names it, and "Close all lines" ends it.
- Done: Nothing of a live room is kept in a table.
- Done: Messages that arrive in the wrong order end in the same picture for all.
- Done: All other tests that the plan names for this task pass, too.

### runs/4d

- For: The phone opens its app also when one company is down.
- Done: The page of the app can speak only to the place that carries this owner's messages.
- Done: An address for the app that somebody put into the database isn't followed.
- Done: The files at the second place are compared every hour, and a changed one stops everything.
- Done: If the way for messages changes, phones don't have to be paired again.
- Done: If the place changes a single letter of a file, that file is named.
- Done: If one of the two places is missing, the page says which, and phones keep what they have.

### runs/5

- For: Whoever has a server of their own needs no company in between.
- Done: The program for it passes the same tests as the other ways.
- Done: Ended by force 500 times, it loses nothing that it has confirmed.
- Done: If its disk is full, it says so and goes on when there is room.
- Done: It survives a clock that jumps by a year.
- Done: Two homes on one server can't see each other or take each other's room.
- Done: Many wrong keys from one address don't slow down the others.
- Done: It calls nobody by itself.
- Done: All other tests that the plan names for this task pass, too.

### runs/6

- For: In the same house the phone reaches the Mac directly.
- Done: Switched off, nothing listens.
- Done: Switched on, no call of Nonlinear's server can be reached that way.
- Done: It listens only where the owner chose.
- Done: The phone knows the Mac by its certificate and refuses a false one before a word is said.
- Done: If the network changes or the Mac sleeps, the page says so, and it comes back by itself.
- Done: If Tailscale isn't ready, the page says what is missing.
- Done: Nonlinear changes something in Tailscale only after a press that shows the whole command.
- Done: All other tests that the plan names for this task pass, too.

### runs/7

- For: The owner changes the way to the phone, and nobody has to pair again.
- Done: Nothing moves before the new way was tried.
- Done: Both ways work until everybody has moved.
- Done: What was sent over the old way still arrives, once.
- Done: A move that was cut off anywhere goes on.
- Done: Two moves begun at once are one.
- Done: There is always exactly one main way.
- Done: A move can be turned round.
- Done: All other tests that the plan names for this task pass, too.

### runs/8

- For: The owner sees how each way works, what it costs and who can see what, and picks one.
- Done: Each way says its five most important things without a press.
- Done: A way that the owner hasn't said yes to says "Not yet".
- Done: For any other address the page asks what it can do, and says what won't work over it.
- Done: The page says how much of the day or month is used, or that there is no limit.
- Done: Each way opens its guide.
- Done: It says who has moved to the new way and who hasn't.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### runs/9

- For: Each way to the phone is attacked before the owner can choose it.
- Done: Each way was attacked by a fresh agent and by one of another model family.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The points of "It works when" are shown 20 times each, with 2, 5 and 25 people.
- Done: The owner has said yes to one page for each way. Until then that way says "Not yet".

### runs/13

- For: The heart of Nonlinear runs on the computers that most servers are.
- Done: The core, the server, `non` and the proofs are built on Linux, and their tests pass there.
- Done: A network drive is known as one on Linux, too.
- Done: 200 programs that want one issue at once get one claim there, too.
- Done: A download has its mark, or a sentence where Linux knows none.

### runs/14

- For: A home that somebody else could get at is thought through before it is built.
- Done: The design says who could attack a home on a server, before it says how it works.
- Done: It settles who the owner is, how windows get in, where agents run and how a home is handed over.
- Done: The owner has said yes to it. Nothing is built before.

### runs/15

- For: Nobody but the owner can take over a home that has no screen.
- Done: At the first start the server shows a picture, and whoever scans it and compares six digits is the owner.
- Done: A second device needs a yes from the first.
- Done: If all devices are lost, a command on the server itself makes a new owner.
- Done: A key is never in the database or a backup.
- Done: Two who scan at once don't both become the owner, and an old backup brings no owner back.

### runs/16

- For: The owner looks at a home on a server just as at one on their Mac.
- Done: The Mac's app shows a home on a server, and says which home it shows.
- Done: Every call of the window gives the same there as here.
- Done: What only a Mac can do happens on the Mac of whoever pressed.
- Done: If the line breaks, nothing is lost.

### runs/17

- For: A group's agents work on one board, each from its own person's computer.
- Done: An agent works for the home with a ticket, from the computer of whoever owns it.
- Done: Ten agents of three people on three computers work on one board.
- Done: 1,000 times one issue is wanted by several, and each time one has it.
- Done: A helper on the Mac starts programs and watches folders for the home, as a piece of its own.

### runs/18

- For: Nobody writes something on a server without knowing who can read it.
- Done: Before somebody joins they read: "This board is on a server that somebody looks after. They can read all of it." The name stands in it.
- Done: Whoever joined before the board moved to a server reads it, too, before they go on.
- Done: Everything else is as with people on a board that lives on a Mac.

### runs/19

- For: A home can move without anybody losing it or having it twice.
- Done: Two handings over that begin at the same moment end with one new home.
- Done: Cut off at any step, there is one home or none, and never two. If there is none, one press mends it.
- Done: An old backup that is started somewhere gets no message.
- Done: Agents, phones and people go on without pairing again, and a live claim stays live.
- Done: Keys travel only sealed from one home to the other.

### runs/20

- For: A home on a server is attacked before the owner's work goes there.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The owner has said yes, and has used it with a test copy for a week first.

### runs/21

- For: A project goes from a Mac to a server, and everybody who works on it comes along.
- Done: A project moves only if both homes have signed it.
- Done: If two new homes want it at the same moment, one gets it and the other is told.
- Done: Cut off at 50 moments, it has exactly one home each time.
- Done: Whoever was away for a month finds the way to the new home, or reads that the old one hasn't answered.
- Done: Whoever doesn't come along keeps what they had on that day, marked as ended.
- Done: Claims end with a handoff before it goes.
- Done: If two people each made it their own, they have two projects, and each says so.
- Done: All other tests that the plan names for this task pass, too.

### runs/22

- For: A friend talks with the strong model on the owner's computer.
- Done: Nothing is lent before a press for one person and one model.
- Done: Only words go there and back, and no tool, file or folder of the lender.
- Done: The answer comes piece by piece, and nothing is missing after a break.
- Done: "Stop" ends it on the lender's computer within a second.
- Done: The lender's own chats always go first.
- Done: The lender can set how much a day, or no limit.
- Done: The lender sees who uses it and how much.
- Done: All other tests that the plan names for this task pass, too.

### saved/10a

- For: It is known what other disks and clouds do with files before the owner's work goes there.
- Done: It is known what our database does on a network drive and on a disk that is pulled out.
- Done: It is known what the Mac asks when Nonlinear first writes to a cloud's folder.
- Done: It is known whether a cloud says that a file has gone up.
- Done: The owner has tried one cloud and an empty project at Supabase, with made-up words.
- Done: Where something doesn't work, the plan has the other way in its place.

### saved/10

- For: The owner's data can live on a bigger disk, and moving it loses nothing.
- Done: The data is copied, checked and only then used from the new place, and the old one stays until a yes.
- Done: What agents and the window write during the move is in the new place, once.
- Done: A `non` that still had the old place open can't write there any more.
- Done: Two moves begun at once are one.
- Done: Cut off anywhere, there is one whole folder that counts.
- Done: If the disk is away at the start, the window says "Connect that disk" and begins nothing new.
- Done: A network drive is known as one, and the page says what can go wrong there and what works.
- Done: All other tests that the plan names for this task pass, too.

### saved/11

- For: If the Mac is lost, the owner has everything back on a new one.
- Done: A backup is locked before it leaves the Mac, and neither the file nor its name shows a word.
- Done: A backup that was changed, or that lacks a piece, says so.
- Done: A backup that somebody else has made is refused, and nothing of it is opened.
- Done: If an older one is there in place of a newer, both are named.
- Done: On a Mac with nothing but the app, the board comes back with the page of words and the storage's key.
- Done: Nothing is sent before the owner has saved that page.
- Done: The usual hourly backup never waits for it, and a day of failures is told.
- Done: All other tests that the plan names for this task pass, too.

### saved/11b

- For: The owner says once where the work of a project goes, and it goes there.
- Done: "This Mac" is always there and can't be taken away.
- Done: There can be any number of other places.
- Done: The nearest choice counts, issue before project before all, and the page says where it was made.
- Done: If a place ends, what lies there stays, new things are saved here, and the owner is told.
- Done: An agent doesn't learn of places that belong to other projects.
- Done: Backups and conversations are locked in a cloud at first, and unlocking them is a choice.
- Done: After a change, what lies in the old place stays, and the page says so.
- Done: All other tests that the plan names for this task pass, too.

### saved/11c

- For: A file is never only on its way: it is safe here until it is really there.
- Done: A file is whole and safe on this Mac before the first byte leaves.
- Done: 200 files over a bad connection with 20 hard stops are each there once, and the same.
- Done: "There" is said only after the place itself has shown that it has the file.
- Done: A cloud's folder whose app is stopped never counts as "there".
- Done: If a newer version comes while the older one is still going up, the newer one is there at the end.
- Done: If the Mac is offline for a week, it waits and says so.
- Done: If something with that name is there already, both stay.
- Done: All other tests that the plan names for this task pass, too.

### saved/11d

- For: The owner's files land where they keep everything else already.
- Done: Cloud apps that are on this Mac are found and offered, and none is asked to sign in.
- Done: Two accounts of one cloud are two places.
- Done: A file that is only in the cloud isn't fetched without need.
- Done: The page says "In Google Drive" only where that can be known, and otherwise "Handed to Google Drive".
- Done: Storage at Cloudflare, Supabase, Backblaze and a server of one's own each work, tried with stand-ins.
- Done: What can cost money is in plain sight when a place is added, and needs a press of its own.
- Done: Other clouds work by the program rclone if it is there, and otherwise one sentence says how to get it.
- Done: All other tests that the plan names for this task pass, too.

### saved/11e

- For: The owner sees for each file where it is and opens it there.
- Done: A project has one line, "Files that agents make: This Mac", and the kinds of files are folded.
- Done: An issue has "Save to …".
- Done: Each file says in a quiet line where it is, with "Show in Finder" and "Open there".
- Done: An agent saves, reads and changes only what Nonlinear has saved in its project's places.
- Done: An agent can't add a place or a key, or take one away, unless the owner gave that right.
- Done: A proof says where its file lies.
- Done: The owner has said yes to the drawings.
- Done: All other tests that the plan names for this task pass, too.

### saved/12

- For: The owner's own programs can read the board from a database that is theirs.
- Done: After 300 random changes the copy says the same as the board.
- Done: A change is there within 10 seconds.
- Done: Whoever reads the copy never sees half a change.
- Done: If the database is away for two days, it catches up, and nobody waits for it.
- Done: No key, nothing private and nothing that wasn't ticked is in it.
- Done: Only its own part of the database is touched.
- Done: "Make it anew" puts right what somebody has changed there.
- Done: All other tests that the plan names for this task pass, too.

### saved/12b

- For: A program of the owner's can also change the board, by the same rules as everybody.
- Done: Switched off, a change in the copy is put right, and nothing comes of it.
- Done: Switched on, each change is done once, also after a break.
- Done: If the board has moved on meanwhile, nothing changes, and the answer names both values.
- Done: A change can do only what its key allows, and every rule of the board holds.
- Done: A new row becomes an issue, and a row that is taken out goes into the trash only with the right for that.
- Done: Its text is marked as text from outside.
- Done: 10,000 changes at once wait and hold nobody up.
- Done: All other tests that the plan names for this task pass, too.

### saved/12c

- For: Places outside of this Mac are attacked before the owner's work goes there.
- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The points of "It works when" are shown 20 times each.
- Done: The owner has said yes to one page: what leaves this Mac now, who can read it, and how to stop it.

### finding/4

- For: Every page can be found by what it means a minute after it was written, and the Mac stays quick.
- Done: A new text is found by its words at once, and by its meaning within a minute.
- Done: Only passages that changed are worked on.
- Done: Nobody has to wait for that work.
- Done: The newest and the most used pages come first.
- Done: The page "Search" says how many pages are done, and goes on after a stop.
- Done: A question goes before the rest of the work.
- Done: It rests while the Mac is busy.
- Done: All other tests that the plan names for this task pass, too.

### finding/5

- For: The owner searches for "refunds" and finds the page on giving money back.
- Done: A search for "refunds" finds a page about giving money back.
- Done: An issue's number, a name and a whole phrase stand first.
- Done: A text that somebody may not see changes nothing about what they find.
- Done: A text that was hidden is gone from the results at once.
- Done: A hit opens the very paragraph.
- Done: A hit on an old page says that it is old.
- Done: Text from outside is marked.
- Done: All other tests that the plan names for this task pass, too.

### finding/6

- For: An agent starts its work with the pages that matter for it, without being told of them.
- Done: A hit says what it is, where it stands and why it was found.
- Done: An agent's search returns matching passages of about 300 words from visible pages and respects "Only some…".
- Done: The map of the pages lists them in order, each with one line on what it is about. If the map gets too long, it shows the upper levels and says how many more there are.
- Done: A page without a text says so. A page that the agent may not see is missing, also from every number.
- Done: The briefing names pages that are linked or that fit, and says nothing if there are none.
- Done: Text from outside is marked in the map, too.
- Done: Growing lists from `non` come in parts with the visible total, how many remain and a command to get the next part. Following it finds every result.
- Done: All other tests that the plan names for this task pass, too.

### finding/7

- For: The owner sees why something was found, and can walk through all pages on a map.
- Done: Each hit says why it is there, and "Nothing fits" is said when nothing does.
- Done: A press on a hit opens the paragraph and marks it.
- Done: "Get it ready" says first how much has to be downloaded and from where, and can be stopped, tried again and removed.
- Done: While pages are being read, the page says how many are done, and those can already be found.
- Done: One switch turns finding by meaning on and off.
- Done: The map of the pages can be walked by keyboard and with VoiceOver.
- Done: It works in the smallest window.
- Done: All other tests that the plan names for this task pass, too.

### finding/8

- For: Finding by meaning is attacked, and it is measured whether it is really better.
- Done: A fresh agent has tried to learn of a hidden page from what is found and in what order, and what it found is mended or written down.
- Done: It has tried to get a stuffed text to the top and to have a false download taken, with the same result.
- Done: It has looked for words of an emptied text in the data folder, and found none.
- Done: The plan's 60 questions were asked in the finished app, and the numbers are written down beside those from the trial.
- Done: A long day with 5,000 pages, three agents, a full disk and many hard stops showed no wrong hit, kept nothing of an emptied text and slowed down no claim.
- Done: The results are in `docs/notes/finding-results.md`.

### finding/9

- For: Agents know what a file is for without reading the whole project first.
- Done: For each language it is known what a file makes and what it uses.
- Done: The same file in ten worktrees is read once.
- Done: A changed file is right again within a second.
- Done: A slow look never writes over a newer one.
- Done: Two worktrees keep their own names apart.
- Done: Files that many others use come first.
- Done: Files that programs made and files that may hold passwords are left out and counted.
- Done: All other tests that the plan names for this task pass, too.

### finding/10

- For: An agent finds the place in the code that it has to change with one question.
- Done: `non code map`, `non code find` and `non code search` are there, also for agents that use tools.
- Done: A name is found first where it is made and then where it is used, by file and line.
- Done: If two things have the same name, both are named.
- Done: If the project's own language server runs, its answer comes first and is called exact.
- Done: Any text can be found, also in a language that nobody here knows.
- Done: An agent gets only the repositories of its project.
- Done: The briefing says what the files of an issue make and who uses them.
- Done: All other tests that the plan names for this task pass, too.

### finding/11

- For: The owner asks for "where do we check the password" and gets the place, if they want that.
- Done: It is off at first, and no code goes to the model that finds by meaning.
- Done: It works only for the worktree or folder that was chosen.
- Done: A piece of code is found together with its comment, its file and its name.
- Done: Files that programs made and files that may hold passwords never go to the model.
- Done: A hit says why it was found.
- Done: Turning it off removes what was kept for it.
- Done: Ten worktrees cost little more than one.

### finding/12

- For: It is measured whether the map of the code helps, and it can't be used to give orders.
- Done: A repository that was made to do harm was tried, with names and files that try to break it or to give orders, and what was found is mended or written down.
- Done: Time, memory and size were measured with 50,000 files and ten worktrees.
- Done: The results are in `docs/notes/finding-results.md`.

### guide/1

- For: The plan for the guide fits the code of the day, and what isn't drawn yet is drawn.
- Done: Each task is read against the code as it is by then, and against the drawings of the guide.
- Done: The sign in a dialog and on the first start, and the panel beside a screen with a side of its own, are drawn.
- Done: The panel as it is at first, "All articles" and the Mac's Help menu are drawn.

### guide/2

- For: An article names keys, buttons and settings as they are called today, because it takes them from the app itself.
- Done: Three articles can be read in the form that the plan gives.
- Done: A mistake in the head of an article stops the build and names the file and the line.
- Done: An article begins with at most three sentences and has at most seven steps and 400 words.
- Done: A key, a setting or a button that isn't there is found.
- Done: A key shows as it is today.
- Done: HTML in an article is shown as text.
- Done: Each of these rules was broken once by hand, and a test noticed.
- Done: All other tests that the plan names for this task pass, too.

### guide/3

- For: On every screen the way to its explanation is at the same place.
- Done: Every screen that is built has one "?" at the right end of its head, also a dialog, the first start and a screen that broke.
- Done: It doesn't move when the guide opens.
- Done: Beside the open guide a screen has the form that fits the room that it has.
- Done: It can be reached and pressed by keyboard, and says whether the guide is open.
- Done: It is quiet in every theme and has enough contrast.
- Done: But for the sign no screen looks different than before.
- Done: All other tests that the plan names for this task pass, too.

### guide/4

- For: Whoever wonders reads beside the screen how it works, and goes on working there.
- Done: The guide is there only after a press, and the next press, Esc or its ✕ closes it.
- Done: It opens with the article for the screen that one is on, and goes along to the next one.
- Done: A place without an article says so and offers the search.
- Done: The search finds an article also by a word that other apps use.
- Done: The screen beside it still works, and in a small window the guide lies over it.
- Done: It opens while Nonlinear doesn't answer, and asks nobody on the internet.
- Done: VoiceOver says its name, and closing it gives the place on the screen back.
- Done: All other tests that the plan names for this task pass, too.

### guide/5

- For: The guide is found where people look for help on a Mac.
- Done: It is written down what ⌘? does on a Mac when the app has an entry for it.
- Done: "Help" in the Mac's menu bar has one entry, and it opens the guide in the window in front.
- Done: If no window is open, one opens first.
- Done: One press is one change, in the app and in a browser.
- Done: The key stands in the list of shortcuts.
- Done: ⌘K has "From the guide" as its last group.
- Done: ? alone still opens the list of shortcuts.

### guide/6

- For: Every screen explains itself, and an explanation that has become wrong is noticed.
- Done: Every screen that is built has exactly one article, and each of its pages is in one.
- Done: Every step of every article was done by hand in the running app, and the article says on which day and in which version.
- Done: A helper who hasn't seen the code did every step again from the article alone, and each place where it stopped is written down.
- Done: Every key, setting, button and command that an article names is there.
- Done: All articles together stay under 250 KB.
- Done: A list names the articles whose files have changed since somebody last read them.
- Done: `AGENTS.md` says that a new screen brings its article.
- Done: All other tests that the plan names for this task pass, too.

### guide/7

- For: The guide is there on the phone, too, also without internet.
- Done: "Guide" is one line under "This phone".
- Done: It works without internet.
- Done: Every screen of the phone has an article.
- Done: Keys of the Mac are left out on the phone.
- Done: A link to a screen that the phone doesn't have is plain words.

### guide/8

- For: Whoever wants to read about all of Nonlinear at once finds a book of it among their pages.
- Done: "How Nonlinear works" stands first in Docs and can't be changed.
- Done: It is in no backup, no count and no brief, and an agent that lists pages doesn't get it.
- Done: It can be hidden, and the "?" on each screen stays.
- Done: "Copy to my pages" makes a page like any other, which a new version never changes.
- Done: The sign in the guide opens the book at the same article.
- Done: Its pictures are made from the app itself, light and dark.
- Done: All other tests that the plan names for this task pass, too.

### guide/8b

- For: The owner can ask any agent how something in Nonlinear works and gets an answer that is true.
- Done: `non guide` and the tool `guide` find articles by words, also while Nonlinear is stopped.
- Done: If nothing fits, it says so and names what is closest.
- Done: Every agent is told in one line that the guide is there, and a brief never has the guide itself.
- Done: A chat whose model has no tools gets up to two articles that fit, and it shows that they were added.
- Done: A link to an article or a setting in an answer opens that very place, and a made-up one stays plain text.
- Done: An article says what Nonlinear can't do yet.
- Done: All other tests that the plan names for this task pass, too.

### guide/9

- For: People and agents find how Nonlinear works by the same search with which they find everything else.
- Done: The search shows articles as its last group.
- Done: "Ask the guide" uses nothing before the press, and says first who answers and what that uses.
- Done: A sentence of the answer that names no article isn't shown.
- Done: A press on a sentence's number opens its article.
- Done: Switched off, there is no box to ask in and nothing is called.
- Done: All other tests that the plan names for this task pass, too.

### guide/9b

- For: The owner hears of a feature at the moment when it would help.
- Done: Above the text field of a chat stands one tip at most, after a message that was sent and never while somebody writes.
- Done: It goes by rules on this Mac. No model is asked and nothing is sent.
- Done: "Show setting" opens that very setting, and "Learn more" the article beside the chat.
- Done: A closed tip doesn't come back until the owner asks for closed tips again.
- Done: No tip is about something that is in use already, costs money or gives agents more rights.
- Done: "Tips" can be switched off in Settings > Chats and memory, for all chats or for one.
- Done: All other tests that the plan names for this task pass, too.

### guide/9c

- For: What the guide says is true, for people and for the agents that answer from it.
- Done: Every claim of every article was compared with the code once, and what was wrong is corrected.
- Done: An AI of another company has read every correction.
- Done: What no article mentioned has one, the most useful first.
- Done: Claims that only a try can decide are in `docs/notes/guide-results.md`, each with its article, and so is what the round found.

### guide/9d

- For: Somebody who does what an article says gets what it promises.
- Done: What no article mentioned by then has one, written before the tries began.
- Done: Somebody who hasn't seen the code has done the steps of every article in the finished app, and every claim that was left open is decided.
- Done: No article says `tried: not yet`, apart from those that need somebody's own account or device. Those are named, and they say so.
- Done: What the round found is in `docs/notes/guide-results.md`.

### guide/10

- For: It is seen whether the guide really helps somebody who is new.
- Done: A helper that has never seen Nonlinear did ten everyday things with nothing but the "?", and each place where it stopped is written down.
- Done: A button was changed without changing its name, and it is written down how long it took until somebody noticed that the article is wrong.
- Done: The owner has worked a day with the guide closed and has then read it on the three screens that they know least.
- Done: What was tried and what wasn't is in `docs/notes/guide-results.md`.

### watching/1a

- For: The plan for what works for an agent right now fits the code of the day, and what isn't drawn yet is drawn.
- Done: The tasks about helpers and background work are read against the code as it is by then, and against what the makers of the AI programs say about their hooks and streams.
- Done: It is written down from which version on Claude Code and Codex tell when a helper starts and ends.
- Done: Three lines are drawn: "Ask agent-a to stop it", "This program doesn't say which helpers it has" and "Shares a run with agent-a".

### watching/1b

- For: Which engine shows pages to an agent is known from trying it, not from guessing.
- Done: The tasks about the browser are read against the code as it is by then.
- Done: The gate that keeps pages away from this Mac was tried before the engine was chosen, and so were presses that an agent makes.
- Done: What each trial showed is in `docs/notes/watching-trial.md`, also what didn't work.
- Done: The questions for the own network, for another program and for a download are drawn, and a page that refuses, sleeps or has ended.
- Done: The owner has decided, if the engine isn't the one that the Mac has already.

### watching/1c

- For: What only a person at this Mac can see is known before it is built.
- Done: The trial app and its scratch folder are ready, and each try takes two minutes at most.
- Done: The owner has done the tries in the table of the plan that they wanted to do, in any order.
- Done: Each answer is written down, and for each try that was left out what is built instead.

### watching/2

- For: Everybody who builds the browser for agents knows who could attack it, and what has to hold.
- Done: `docs/notes/watching-threats.md` says for each way what stops it, where, and which test holds it.
- Done: Somebody who didn't write it has looked for a way that is missing, and what they found stands in it.

### watching/4b

- For: Whoever signs in to a website in the built-in browser with a passkey, such as at "Sign in with Apple".
- Done: The page's request opens a QR code in the protected pane; an iPhone that scans it signs the owner in.
- Done: No page can ask in another website's name, and no agent can start it or see the code.
- Done: Without Bluetooth it says what is off, and "Open in your browser" stays.

### watching/6

- For: The browser for agents opens websites only after somebody has really tried to misuse it.
- Done: A fresh helper that knows only the list of attacks has attacked it on a test copy, as a website, as an agent and as a program.
- Done: What it found is mended and was attacked once more.
- Done: Agents of three AI programs filled in a form, found an answer in a long page and tried an app, ten times each, and how often it worked is written down.
- Done: Ten tabs were open for a long day with a sleep and a locked screen, and the memory is written down.
- Done: The owner has read one page about what was tried and what stays open, and has said whether websites may be opened.

### watching/7

- For: You can see an agent’s helpers and background commands from Crew and beside a chat.
- Done: Crew shows the individual tasks behind each agent’s counts, including when agents share a run.
- Done: Background tasks shows when the program last reported a task and whether it reports helpers or commands.
- Done: Opening a task shows its available text, and closing it stops requests for the text.
- Done: The page offers Stop only for a command the server can stop and lets you ask the agent about other tasks.

### watching/8

- For: You can follow work that continues after an agent moves on and stop a command without interrupting other work.
- Done: On a Mac, stopping a command left by a run stops only that command, even when a process number has been reused.
- Done: Project chats show each helper and command once, including work reported by more than one source.
- Done: Each project chat can stop a task when its program supports that action and says when it cannot.
- Done: A chat with a running task stays active, and stopping a server in use by another tab asks first.

### watching/9

- For: You can follow an agent’s background work beside the conversation without interrupting it.
- Done: A project chat follows the right agent or issue once the chat identifies it.
- Done: The sidebar button counts only active tasks, closing the tab ends its watch, and only the open entry requests output.
- Done: Stop sends once and waits for a status update or shows the refusal.
- Done: Asking the agent to stop a task keeps any text in the message box and sends nothing until you press Send.

### watching/10

- For: Somebody away from their Mac sees what works for an agent, and can stop it.
- Done: The phone shows the same lines as the Mac and says how old they are.
- Done: Stopping something needs the right for the daily work, and without the Mac it waits and says so.
- Done: A picture of a page is made when the phone asks for it and is kept nowhere, and there is none while the owner has the page.
- Done: Nothing can be pressed in such a picture.
- Done: All other tests that the plan names for this task pass, too.
- Done: The owner has worked a day with three agents that use helpers, and has said whether the panel shows what they wanted to know.

### needless/1

- For: Plans change, and so can their dates, drafts and published words.
- Done: The dates of every planned cycle can be changed, and its neighbors follow. Finished cycles stay as they are.
- Done: The running cycle can end earlier or later, and the next one can begin a few days earlier.
- Done: A cycle can be longer than eight weeks, more than 15 can be planned, and the time for 200 weekly cycles is written down.
- Done: A project that waits for 26 weeks of history gets its finish date.
- Done: Another template becomes the default in one step with one undo.
- Done: Each author has their own draft of a project update, and nothing comes out without the owner's yes.
- Done: A published update can be corrected by its author and the owner. It says so, and the earlier words can be read.

### needless/2

- For: Whoever adds or removes something by mistake takes it back at once.
- Done: ⌘Z takes back a new comment, project, team, page, file or link, unless somebody has used it since.
- Done: Resolving a note and skipping a scheduled issue can be undone while nothing has followed.
- Done: A status that no issue ever used can go to Trash, and its type can change while no issue is in it.
- Done: A comment or subpage comes back together with its issue or page in one step.
- Done: Adding a link that is in Trash offers to restore it.
- Done: A project or team goes to Trash after one question that lists who works there.
- Done: Every other new thing that can't be undone yet can be, or its reason is written down.
- Done: The long random walk through undo finds nothing lost.

### needless/3

- For: Agents and the owner hand work, questions and answers to each other without detours.
- Done: A question can be withdrawn by the agent that asked and by the owner, and the issue is free for others again.
- Done: An issue can wait for one agent that isn't on shift, and nobody else gets it meanwhile.
- Done: The owner gives finished work to one agent for review, and nobody checks their own work.
- Done: Pauses can be changed while everything is stopped, and nothing starts because of it.
- Done: The owner can lead a project, and several agents can sort Triage.
- Done: An agent corrects its own comment, and the owner changes an answer later. Both say so.
- Done: Snoozing leaves a claim alone, and works for several issues and outside reports.
- Done: A press on Refresh in Usage looks again at once.

### needless/4

- For: Fields, types and boards can be changed later, and several issues at once.
- Done: Choices of a custom field can be added, renamed and recolored, and no issue gets another value by it.
- Done: The type and team of a custom field can change after a question that counts what doesn't fit.
- Done: Every issue type can have its own reviewer, and go back to what holds for everything else.
- Done: Who reviews pull requests can be chosen apart from who reviews issues, and all lines from before decide the same.
- Done: A team's label can be used in all teams.
- Done: Issues of several teams get their shared project, an estimate of the same scale, or no milestone and no cycle, in one step.
- Done: A card can be dropped into another priority, project, owner or agent.
- Done: Flags can be hidden on cards, and a one-day issue can be moved to an earlier day on the timeline.

### needless/5

- For: Conversations can be searched, kept and answered to their end.
- Done: Find in a chat looks through the whole conversation.
- Done: Copying or saving a conversation takes all of it in one press, or says that it failed.
- Done: An imported conversation can be renamed and kept for good.
- Done: What is ticked can be imported while the list still loads.
- Done: A comment and a message in any room can have several files, and all of them are in the backups.
- Done: The search across rooms goes on to its end.
- Done: A room can be marked as read or hidden without opening it.
- Done: An Inbox line can be answered when nobody has its issue.

### needless/6

- For: The canvas sets no number that somebody could reach in ordinary use.
- Done: More than six versions and more than ten opinions can be asked for, and a request goes whole or not at all.
- Done: A new canvas can start with several agents.
- Done: The same part can be duplicated again and again.
- Done: A note can be about nine parts or more, and every part of a big screen can be pointed at.
- Done: A project can keep more than 60 styles.
- Done: A canvas can be sent to a finished issue, and moved to another project or issue.

### needless/7

- For: Nobody has to guess whether an issue exists.
- Done: Every picker of issues finds finished and older ones.
- Done: An issue is found by its title, however many comments and files mention the same words.
- Done: Every list that is cut says how many there are and goes on.
- Done: A long pasted passage is looked for with all its words, and the slowest search is measured before and after.

### needless/8

- For: Docs and files take what people have.
- Done: Two folders with the same name can be in Docs, under different names there.
- Done: A page moves to another project after a question that says who can read it there.
- Done: Agents list, compare and check versions of pages with their tools.
- Done: One requirement can be proved with several files, and the backups have them all.
- Done: A PDF can be enlarged beyond 400 percent, and any emoji can be a reaction.
- Done: Every link that can be saved can be opened.
- Done: Long goals, more than 50 files for a new issue and more than 20 choices in a question are taken.
- Done: Every other number in the list of sizes has its reason, or is gone.

### needless/8b

- For: Code, keys and repositories have no end that nobody is told about.
- Done: A note on code can be about more than 200 lines and have a picture.
- Done: Before a file is quoted in a chat its lines are shown, and the whole file can be chosen.
- Done: A long quote can be read to its end, and side by side can be chosen in a narrow window.
- Done: The search goes through big source files, and the list of changed files goes on after the first 2,000.
- Done: Every repository of a GitHub account can be chosen, and a team can have more than 100.
- Done: Saving a key never changes how long it tries again.
- Done: A common shortcut can be used for Quick Add after a warning.
- Done: Another pane can be opened while one fills the window, and two backups can be looked at together.

### needless/10

- For: The owner can change the AI in the middle of the work.
- Done: Another model of the same AI on the same account goes on at once, with the folder and the permissions as they were.
- Done: Another AI or account gets nothing before the owner has said yes in the Mac's own question.
- Done: A box in that question turns it off for later, and counts only together with the yes.
- Done: The same choice is a switch in Settings, and only the Mac's own question can turn it off.
- Done: With the question off, the picker still says which folder the AI gets and what it may do there.
- Done: The chat says where another AI went on.
- Done: No agent, no page and no retry can switch the AI.

### needless/11

- For: Work that two teams share is one project.
- Done: A project can have several teams, and one of them leads.
- Done: A project moves to another team in one step with one undo.
- Done: The question names which agents can see the project afterwards.
- Done: A team that leaves leaves none of its issues in the project.
- Done: Agent access to the project's folders goes off when a team joins, and undo doesn't turn it on.
- Done: Every place that goes by a project's team was looked at, and the pull request lists them.
- Done: An import that runs again keeps the teams that the owner chose.
- Done: The new field and its questions are drawn.

### needless/12

- For: The letters of a team's issue IDs can be corrected.
- Done: Every old ID finds its issue, also after two renames and after going back.
- Done: No number is given out twice.
- Done: Automations, drafts, favorites and open windows go along.
- Done: A branch and a pull request with the old ID still move their issue.
- Done: A prefix can have up to 20 letters and digits.
- Done: The time for 5,000 issues is written down.
- Done: The question before it says how many issues get new IDs.

### needless/13

- For: The owner decides what agents may change, and isn't stuck with the first choice.
- Done: Everything that only the owner can change today is in one list with what it is called on the page.
- Done: The owner can allow it for all agents, for a project or for one agent, and the nearest choice counts.
- Done: Without a choice of the owner's, everything is as it was.
- Done: An agent never gets more rights by a change that it may make.
- Done: An agent never lowers the proof that its own work needs.
- Done: The window, the command line, the tools and undo ask the same decision.

### needless/14

- For: A picture says more than its description, also in a chat on a plan.
- Done: What each program takes is written down from its own pages, with the day.
- Done: The owner has sent one picture and one text file in a chat on each of their plans.
- Done: What a program doesn't take stays in the draft, and the message says why.
- Done: A file never makes a chat that only talks ask for a tool.
- Done: The look for passwords comes before a file goes to a company.

### needless/15

- For: Somebody who works in one folder needs no second copy for a chat.
- Done: The owner can pick a project's main folder, and a worktree stays the first choice.
- Done: The Mac's question says that the owner's own changes and the agent's then lie in one folder.
- Done: Writing into the folder of git always asks.
- Done: The question says whether the files from before can be brought back.
- Done: A fresh agent has attacked it, and what it found is mended.

### needless/16

- For: The owner is asked in place of a silent no.
- Done: A request for the network names the host, and one for a folder its whole path.
- Done: Every question says how long the yes counts.
- Done: A yes for one step isn't one for the next.
- Done: A request that Nonlinear doesn't know is refused, and the chat says so.
- Done: No page and no agent can answer.
- Done: A fresh agent has attacked it, and what it found is mended.

### needless/17

- For: A paid mode is the owner's choice, and its price is said.
- Done: Ultrafast is off until the owner turns it on at the account, in the Mac's own question.
- Done: It is only shown for an account that has it.
- Done: Undo, a new chat or an agent never turns it on.
- Done: While it is off, the chat's tuning leads to the switch.

### needless/18

- For: A small change to the main copy needs no other program.
- Done: The main copy can only be read until the owner says yes for that repository.
- Done: A file that changed outside is compared before it is saved.
- Done: The setting says what can go wrong, and stands in sight.
- Done: Agents don't get more rights by it.

### needless/19

- For: Nonlinear is only called done after somebody has looked for needless rules once more.
- Done: Three readers who built none of it have gone through the code behind the window, the window, and the running app on the Mac and the phone.
- Done: Each thing that they found is mended or has its reason written down.
- Done: Each reason from the first time was looked at again and is still true.
- Done: The owner has read one page about what was found, what was mended and what stays.
