# Nonlinear: design

Date: 2026-12-24
Status: **approved by the owner on 2026-12-24**, then changed the same day at the owner's request (see 1.7). **The changed parts are waiting for a second look:** how the phone connects, how the orchestrator's chat runs, and stage 9. None of them affects stage 1a. On 2026-12-26 the owner's wishes of the night before were added; they are marked with that date. When this was written, nothing had been built. Tested once by a reviewer who had not seen the conversation; their eight questions are answered in the text.

**How to read this.** Part 1 is for the owner, in plain English. Part 2 is for whoever builds it. The shared foundations and stage 1 are detailed enough to plan from. Stages 2 to 10 are outlines, and each one gets its own short design before anyone plans it.

**Who decided what.** Choices are marked in one of three ways:

- **Owner's decision**: the owner asked for it or said yes to it directly.
- **Default, go-ahead given**: I recommended it, said I would use it unless told otherwise, and the owner said "Write the design".
- **My call**: I filled it in while writing. The owner has not seen it before. Section 1.7 lists the ones worth checking.

This file will be public once the repository exists, so it names no private projects, accounts or people. Details about the owner's current setup are in `~/Developer/nonlinear-private/switch-over-notes.md`, which must never be committed here.

---

# Part 1: for the owner

## 1.1 What this is

Nonlinear is an issue tracker and workspace for agentic AI work: yours, and that of your crew of AI agents. It looks and feels like Linear, runs on your Mac, and opens on your iPhone from the home screen.

Linear is built for teams of people. You are one person directing many agents from several companies. So the parts Linear treats as extras are the center here: who has what, whether they are still alive, whether the work is proven, and what is waiting on you.

## 1.2 What it should fix

These come from how your fleet works today:

1. **Two agents can take the same issue.** Today's tool looks at who owns an issue, then takes it in a second step. Two agents doing that at the same moment can both succeed.
2. **An agent that disappears keeps its issues.** Nothing notices, and nobody else can pick the work up.
3. **"Done" often means "merged".** Nobody may have checked that it works.
4. **Your questions are scattered.** Agents need answers from you, and the list of questions lives in a file on one computer.
5. **Lessons don't travel.** What one agent learns the hard way, an agent from another company often has to learn again.

**It works if** you can open your phone, see who is doing what, answer everything that needs you in a few minutes, and trust that "Done" means someone checked.

## 1.3 What it must not become

- **A copy of the old dashboard.** You called its layout "kind of a mess". None of its screens come over.
- **A place that forces you out of the Claude app.** Your coding sessions can stay there, and Nonlinear shows what they do. From stage 11 on you can also work entirely inside Nonlinear *(changed at your wish on 2026-12-26; before, it had no terminals)*. It has no voice. It has chats of its own with every model you have *(added at your wish on 2026-12-26, stage 12)*, one with your orchestrator, and rooms where agents and you leave each other messages.
- **Something that costs money by itself.** Everything runs on plans you already pay for or on free ones that stop, instead of billing you, when they run out. The one exception is yours to make: work that you put on an API key, inside a limit that you set, or without one if you say so *(asked for on 2026-12-27)*.
- **Tied to today's names.** "Distaff", "Merino", "Weld" and the others are only sample names in the drawings. You name the orchestrator and every agent yourself, and each project can use different ones.
- **Something that makes agents wait.** If Nonlinear is closed or broken, agents keep working and are told so plainly.
- **Something that deletes.** Everything removed goes to a trash that only you can empty, or that empties itself if you set a time for it.

## 1.4 How it works, in short

One app runs on your Mac all the time, with a small icon in the menu bar. Closing the window doesn't stop it. That app holds the database (one file on your Mac), shows you the window, answers your agents, and starts agents when your orchestrator needs them.

- **Agents** use a small command called `non`, for example `non claim NON-14`. Claude and Codex can also use it as a built-in tool.
- **Your orchestrator** has a chat window, on your Mac and your phone. Ask it anything about the plan, or tell it to change something. Behind the chat, Nonlinear runs the same Claude Code program you already have, signed in as you.
- **Your phone** opens a small online copy of your board. It lives on Cloudflare's free plan, in an account you already have. It will be scrambled, so that only your Mac and your phone can read it.
- **GitHub** is checked regularly, using the GitHub sign-in already on your Mac.

**What it costs: nothing extra.**

- **The phone.** Cloudflare's free plan allows 100,000 requests a day. If you ever passed that, the phone copy would stop updating until the next day. On the free plan it stops and doesn't bill, and your Mac would carry on. Before stage 2, check that the Cloudflare account we use really is on the free plan.
- **The chat and the agents.** They count toward your normal Claude and Codex plan limits, not a separate bill. Anthropic's help pages say so. Usage resets matter to you, because they are why you left Paseo. Anthropic's page now says that a reset also counts for Claude Code; only its button is in the Claude app. That gets tried once before stage 6 is built. If your Claude account has "usage credits" turned on, Claude can charge for work past your limit, so keep that off. Nonlinear also stops starting agents when a limit is close.
- **Tailscale** isn't needed. It's an app, not a device, and it is free for personal use. But its free plan is only for non-commercial use, and it works only while your Mac is awake. The online copy has neither problem.
- **API keys, only if you want them** *(asked for on 2026-12-27)*. Some plans come with dollars for the API each month. You can put in keys for each of the companies whose agents Nonlinear knows, and for any other service, and choose what runs on them. An agent does on a key all that it does on a plan. You set limits in dollars or none, and always see what was spent. Whether a key can cost real money depends on your account there, and the page says what does it.

## 1.5 The order

Each stage ends with something you can use. Nothing you asked for is dropped; section 1.8 shows where each request lands.

| Stage | What you get |
|---|---|
| 1. A board agents can trust | Issues, projects, board and list, safe claims, briefs, simple attachments, Waiting on you, an inbox with notices on your Mac, flags, your AI accounts, usage and stats, shared brain, all four themes in light and dark, backups, and "Practice" with a copy of your Linear data |
| 2. Your phone | The app on your home screen, answering from anywhere even while your Mac sleeps, notifications, and what happened while you were away at the top of the Inbox |
| 3. GitHub in full | Checks, review comments and "ready to merge" on each card, proof before Done, worktree cleanup. **After this stage, an existing project can move over for real** |
| 4. Make it yours | Appearance page: your own colors, a font for each part of the app, three icon sets. Calendar, table, timeline and dependency map. Saved views and your own fields. Quick-add from anywhere on your Mac |
| 5. Rooms and crew | Group rooms, one-to-one messages, who is on shift, resting and pausing |
| 6. The orchestrator | First the chat window. Then goals: it writes a plan, you approve it, and it runs other agents. Then who does what, one page of rules for your agents, and ways of working |
| 7. Files and docs | Open and edit files in the app, wiki pages for each project |
| 8. The canvas | Sketching screens together with your agents: draw, talk, mark a spot and write what you think of it. Its first part needs only stage 1 and can come early |
| 9. All the rest of Linear, and its best add-ons | In seven parts; see 2.13 and the full list in `docs/linear-parity.md`. The sixth has sharing single things with somebody who has a Nonlinear of their own, and the seventh writing and drawing at the same time. "Send a copy" is in the fifth |
| 10. Cloud agents | A safe way in for agents that don't run on your Mac. And, if you put in an API key, agents that Nonlinear starts in the company's cloud |
| 11. The workbench | A coding environment of our own inside Nonlinear: files, editor, terminal, the running app, agents at work beside each other, and the room next to it. In four parts; the first, watching agents work, can come right after stage 3 |
| 12. Chats | Talk with any model you have, on your AI accounts, on this Mac or on another computer of yours: pick one, and it starts. Several beside each other, to move, to resize, and in tabs. **Its first part comes right after the window (1b)**, before the practice copy has to be done; later the same chats work in your projects |
| 13. For everybody | A download that opens on any Mac, new versions, settings that show the few things first, and a setup that leads through all of it. The settings come early, the setup last |
| 14. Add-ons | *An extra, after everything else, and nothing waits for it.* You build your own pieces for Nonlinear, or an agent builds them from your words, and people can share them |
| 15. A Windows version | *After the Mac version is finished and in real use, and nothing waits for it.* The same Nonlinear on a Windows PC |

Some plans stand beside the stages, because they belong to several of them: [watching agents](../plans/2026-12-29-watching-agents.md), with a browser for them, [tools and skills](../plans/2026-12-27-tools-and-skills.md) for your agents, [more AI programs](../plans/2026-12-27-more-ai-programs.md), [API keys](../plans/2026-12-27-api-keys-and-cloud-agents.md), [OpenRouter](../plans/2026-12-27-openrouter-and-other-services.md), [where it runs](../plans/2026-12-27-where-it-runs.md), [where work is saved](../plans/2026-12-27-where-work-is-saved.md), [finding things](../plans/2026-12-27-finding-things.md) by words, by meaning and by a map, and [the guide](../plans/2026-12-29-the-guide.md), which has an article for every screen. [The list of plans](../plans/README.md) says when each comes.

## 1.6 Limits you should know about

1. **Your orchestrator's chat lives in Nonlinear, not in the Claude app.** The same goes for the helpers it starts. Sessions you open in the Claude app can still claim issues and use everything here, but Nonlinear can't open one there for you.
2. **Nonlinear can wake only the agents it started.** A session you opened in the Claude app gets its messages the next time it does something. If it has finished and gone quiet, it waits for you.
3. **A usage reset for Claude is pressed in the Claude app,** on the web or on the phone. Nonlinear can tell you that one would help. Codex has a way for other programs to use one (seen in the interface description that Codex 0.172.0 prints of itself, not tried), so there Nonlinear can offer the button, with a question each time (stage 12b).
4. **Agents that run in the cloud can't join until stage 10.** A project that uses them should stay on Linear until then, or stop using cloud agents for that project. The cloud runs that Nonlinear starts on an API key *(asked for on 2026-12-27)* come with stage 10 too. They hand in a branch on GitHub and don't join in.
5. **While your Mac sleeps, nothing gets worked on,** except in such a cloud run. Your phone shows the last update, with the time, and holds your answers until the Mac wakes.
6. **Agents on your Mac could cheat if they tried.** They all run as you, so one could read another's key. The keys stop mix-ups. They don't stop a hostile program.
7. *(With stage 9f.)* **What you share can't be called back** once somebody has read it. While your Mac sleeps, the others see the last state, with the time.

## 1.7 Decisions

**What you decided on 2026-12-24, after reading the first version:**

1. **Your old dispatcher isn't used.** It's defunct. Nonlinear gets its own small way of starting agents and its own rooms. Useful pieces may be borrowed, never the whole thing.
2. **Nonlinear tracks its own construction first.** Your existing projects follow after stage 3, one at a time.
3. **All of Linear's features go in**, plus the popular add-ons people have made for it. Every one is listed in `docs/linear-parity.md` with its stage.
4. **It must cost nothing.** Either it works with what you have, or it uses a free online database.
5. **The orchestrator gets a chat window.**
6. **No agent names are built in.** Each project chooses its own.

**Defaults you gave the go-ahead for:** Rust with Tauri (the kit that turns a web screen into a Mac app); private to you at first; the MIT license; a public repository at `mmayasaurus/nonlinear`.

**What you asked for on 2026-12-25, late in the evening:**

1. **Your accounts, not paid keys, unless you say otherwise.** Nonlinear starts the programs that the AI companies make, and those use your own sign-in and your own plan. At first these are the ones of Anthropic, OpenAI and Google. *(Asked for on 2026-12-27:)* Kimi, Grok, Muse, DeepSeek and OpenRouter come too, beside GLM, which works inside of Claude Code already, and each company has both ways, signing in and a key, as far as it offers both. A page shows which of them are on your Mac and signed in, and a button opens the program's own sign-in. Nonlinear has no sign-in form of its own: Anthropic doesn't allow other apps to have one, and your sign-in needn't pass through Nonlinear. OpenRouter has a page made for other apps, and that is used. *(Changed at your wish on 2026-12-27:)* you can also put in API keys, as many or as few as you like, and mark work that runs only on them. Without a key nothing changes. No agent goes from a plan to a key by itself, unless you turned on "plan first, then API" for that project or issue.
2. **Notices and flags inside the app.** The inbox moves from stage 2 to stage 1. Every card shows why it needs a look, and you can put your own flag on any issue.
3. **A canvas to sketch on with your agents,** with feedback by talking and by marking spots. That is stage 8, made bigger, and it can come early.
4. **A coding environment, built completely into Nonlinear** *(2026-12-26)*. Not Paseo and not VS Code in a tab: our own, next to the rooms. It uses free building blocks for single pieces, such as the text field of the editor, as the window does too. That is stage 11.
5. **Every chat with an agent shows what that agent is working on** *(2026-12-26)*: its issues and its pull requests, live, so that you can follow along.

**What you asked for on 2026-12-27:**

1. **No limits of our own.** What we would advise against is a setting with one honest sentence (2.1, rule 12). Where this document says "never", "at most" or "only the owner", it says how it is at first, unless it names a fact.
2. **Sharing with other people who have their own Nonlinear,** any number of them. Each thing has one home, and two boards are never merged. Nothing runs through the makers' accounts.
3. **Everything that gets connected has a guided way.**
4. **Add-ons that people build themselves,** as an extra, after everything else.

**What you decided on 2026-12-28:**

1. **One account can have several allowances, and Nonlinear shows each and sends work to the one with the most room** (a proposal; you said "I love that idea!"). Each allowance has a plain name, which models it is for, what is left if the company says so (or "Not known", never a guess), when it starts anew, and whether using it costs money. "AI accounts" and "Usage and stats" show each one as a line of its own, never hidden behind an average, and when one allowance is used up, the account isn't if another allowance on it still has room.

**My calls, worth a glance:**

- **Issue numbers survive the move.** An issue called `ABC-123` in Linear is still `ABC-123` here, because branches and pull requests already use that name.
- **"Stuck" is a flag, not a step.** An issue remembers where it was, so clearing the flag puts it back.
- **Moving from Linear is one-way, at first.** You can copy as often as you like to try it out. On the day you switch, Nonlinear becomes the real one and Linear stays as it was, untouched. Keeping both in step can bring back double claims, so that is a choice for each team, off at first (9e).
- **Each project group is called a team**, as in Linear. A team has its own issue prefix, repositories and rules. The mockups don't show the team switcher yet. It goes beside the Nonlinear name at the top left.
- **File editing has a fence.** The app opens only folders you add. At first it doesn't write to a repository's main copy and hides files that usually hold passwords; both are settings for each repository (stage 11).
- **An agent can pass on an answer you gave in chat.** It's marked as reported, and one press takes it back.
- **Nonlinear tracks its own construction once the window exists.** Until then, its work is listed on GitHub.
- **Busy agents keep their issues.** Nonlinear also watches for file changes, so an agent that is quietly coding isn't mistaken for one that has left.
- **The phone uses both: your Mac and a small online copy.** You said either would do. I kept the real database on your Mac and put a scrambled copy on Cloudflare's free plan. That gives your phone's app an address on the internet, so stage 2 gets a security review and a separate yes from you before it goes live. If you lose your phone, you cancel its key from your Mac.
- **The orchestrator's chat runs your Claude Code program in the background.** The other way is Codex, and you can pick either one for each project. *(2026-12-27:)* Gemini and GLM can be picked too, with what is weaker about each beside it.
- **Some items on Linear's price list aren't features.** Phone support, contracts, invoices, uptime promises and legal certifications are services a company sells. There is nothing to build, so they are listed and marked that way.
- **Fonts:** six come built in, plus your Mac's own, two for code, and any font file you add.

## 1.8 Everything you asked for, and where it is

| You asked for | Where |
|---|---|
| Mac desktop app in Rust | Stage 1 |
| iPhone app pinned to the home screen | Stage 2 |
| Local database that the phone can still update | Stages 1 and 2 |
| Projects, tasks, boards, tags, phases of completeness | Stage 1 |
| Other views of task lists | List and board in 1; calendar, table, timeline, dependency map in 4 |
| Everything else Linear has, company features included | Stage 9; full list in `docs/linear-parity.md` |
| Popular add-ons people made for Linear | Spread over stages 3 to 9; same list |
| Costs nothing | Throughout; see 1.4 |
| Hand-drawn icons, several icon sets | Pencil set in 1; Stamp and Yarn in 4 |
| Several styles with different colors, adjustable by hand | Themes in 1; your own colors in 4 |
| A dark version of every theme | Stage 1 |
| Different fonts for different parts of the app | Stage 4 (the pieces it needs are built in stage 1) |
| Issues linked to pull requests | Basic in 1; full in 3 |
| Agents claim issues and track what they own | Stage 1 |
| Things people wish Linear had | See 1.9 |
| Useful parts of Paseo, orchestration tools | Stages 5 and 6 |
| Agent chatroom and one-to-one messages | Stage 5 |
| An orchestrator like Claude's Projects | Stage 6 |
| A chat window for the orchestrator | Stage 6, first part |
| Say who does which kind of work, write rules for every agent or for some, on one page, and "Custom instructions" where you pick a model *(2026-12-29)*, and ways of working with rounds of review *(2026-12-27)* | Stage 6, third and fourth part. The plans are `2026-12-27-who-does-what-and-ways-of-working.md` and `2026-12-27-ways-of-working-and-rules.md` |
| Tools and skills for your agents, set up once and used by all *(2026-12-27)* | `2026-12-27-tools-and-skills.md`: the page after 1b, the tools beside 12b, the skills with 6c |
| Share projects, pages and chats with somebody who has a Nonlinear, rooms with other people, and a page for each person *(2026-12-27)* | Stage 9f, first half. Working in the same page at the same moment: 9g |
| Send a copy of a project, a page or a chat as one file *(2026-12-27)* | Stage 9e |
| Work saved on this Mac, in a cloud of yours or in a database of yours, and ways to the phone other than Cloudflare *(2026-12-27)* | `2026-12-27-where-work-is-saved.md` and `2026-12-27-where-it-runs.md` |
| Settings that show the easy things first, a setup for everybody, guided ways, and ready examples *(2026-12-27)* | Stage 13. The part for guided ways is made in stage 2 |
| Building your own add-ons, and a list where people find them *(2026-12-27)* | Stage 14, an extra after everything else |
| Your own names for the orchestrator and every agent | Stage 1 |
| File attachments | Add, view and download in 1; edit in 7 |
| Open, view and edit files in the app | Stage 7 |
| Pages and project wikis, like Notion | Stage 7 |
| Agents find what they need in pages, documents and code, also when it is said in other words, and get around by a map *(2026-12-27)* | `2026-12-27-finding-things.md`: issues and decisions after 1b, pages with stage 7, code after the first part of stage 11. All on this Mac. In the [trial](../../notes/finding-trial.md) on 2026-12-28, today's search with EmbeddingGemma 2 found 40 of 50 instead of 15. With meaning off or still being prepared, any word counts if the matches weigh enough (19 of 50). Code by meaning is off at first |
| Mockups made in the app | Stage 8 |
| A canvas to sketch on with agents, talking as you go and marking spots | Stage 8. The first part can follow right after stage 1; talking beside it needs stages 5 and 6 |
| A coding environment of our own, next to the rooms | Stage 11, in four parts |
| Signing in with your AI accounts instead of paid keys | Throughout. The page that shows them, and what is left on each allowance of each account: stage 1 |
| OpenRouter with all its models, "Make an agent of it" at every model, any other service by its address and key, and any other program | First of all the new ones, because trying it costs nothing: chats after 12a and the first tasks of the keys, work in projects after 12b. The plan is `2026-12-27-openrouter-and-other-services.md` |
| Accounts of more companies: Kimi, Grok, Muse, and DeepSeek inside of Codex. GLM, which works in Claude Code already, may take Codex too | After the accounts of 1b, one program at a time, each after a trial. In chats and projects with stage 12. The plan is `2026-12-27-more-ai-programs.md` |
| API keys for all these companies, if you want them, and work that runs only on API, or on the plan first and then on API | On this Mac: right after the second part of stage 12. In the company's cloud: stage 10. The plan is `2026-12-27-api-keys-and-cloud-agents.md` |
| Chats with every model, online, on this Mac or on your other computers, several on the screen, to move and resize, with tabs | Stage 12, first part, right after 1b |
| Chats on a ChatGPT plan without Codex on the Mac *(2026-12-27)* | With the first part of stage 12, after a trial of one sign-in and one answer. The plan is `2026-12-27-more-ai-programs.md` |
| Conversations are kept as long as you want, also when a program takes its own away after 30 days *(2026-12-27)* | Stage 12, end of the first part: on this Mac or in another folder. In a cloud with the plan for where work is saved |
| Those chats working in a project, with the hooks; one of your own models, here or on another computer of yours, as one of the crew (at first under an agent's supervision, a setting) or as a helper that an agent asks | Stage 12, second part |
| Notices and flags in the app | Stage 1. On the phone: stage 2 |
| Public GitHub repo, pull requests as we build, a license | Before stage 1 starts |
| A how-to guide that explains every screen and what to do there, always at hand and searchable, behind a small "?" and as the first book in Docs *(2026-12-29)* | `2026-12-29-the-guide.md`: the "?" in every screen's top bar, the guide beside the screen and its articles at the end of `⌘K` with the first real use of 1b, the book with stage 7, on the search screen and for agents with finding things and stage 12. From then on every screen brings its article |
| A browser that agents use inside the app, and beside each chat its helpers and what runs in the background *(2026-12-29)* | `2026-12-29-watching-agents.md`: first the helpers and commands of every agent in Crew, second the same panel beside a chat with the first chat that works (12b), third the Browser, with the running app in it first and websites after an attack and a second yes |
| Looks like Linear, just better | Throughout |

## 1.9 What it has that Linear doesn't

- A claim that is safe when two agents reach for the same issue, and that ends when the agent goes quiet. *(1)*
- A warning when two issues touch the same files. *(1, sharper in 3)*
- One place for every question waiting on you, with the agent's own pick, answerable in one tap. *(1, phone in 2)*
- Notes that pass from one agent to the next. *(1)*
- A shared brain that every agent reads before starting. *(1)*
- A check for duplicates before a new issue is filed. *(1)*
- Several owners on one issue. Linear allows one. *(1)*
- Undo for one agent's changes. *(1 for a single change; 5 for "everything since 2 PM")*
- Changes made without internet that arrive later. *(2)*
- "Merged" kept separate from "Done". *(1, stronger in 3)*
- Time spent, measured from claims, with no timer to start. *(1)*
- Your own fields on issues. *(4)*
- A second opinion from a different company's model. *(6)*
- Help planning around usage limits. *(5)*

## 1.10 What your approval of the look covers

You approved the first mockups: Board, All issues, Issue, Waiting on you, Rooms, Shared brain, Plan, Files, Crew, the phone screens and one version of each theme. These came afterward, and you haven't given a verdict on them: Docs home, the wiki page, the Mockup screen, the missing light or dark half of each theme, the Appearance page with your own colors and fonts, and the orchestrator's chat on the Plan screen.

Not drawn yet: Calendar, Table, Timeline, the dependency map, the Inbox, the team switcher, creating an issue, Settings, pairing the phone, and everything in stage 9. Each gets drawn for you before it is built.

---

# Part 2: for the builder

## 2.1 Constraints

1. The owner directs the work and is new to code. Every message the app shows must make sense without technical knowledge.
2. **Never block an agent.** An agent asks a question and moves on to other work. The one exception is the owner's: "Also for agents that I open myself" (6d), off at first. Even then nothing is held if the server doesn't answer.
3. **Never lose work.** No permanent deletion except by the owner, item by item, or by the trash's own clock, which the owner turns on (2.5).
4. No credentials in the repository, the logs or the database. Nonlinear doesn't read, copy or store a sign-in for any AI program or for GitHub by itself. *(2026-12-27:)* whether agents may sign in for the owner, with a sign-in that another app on this Mac has, is a choice at each connected account: "Ask me each time" at first, "Yes, without asking" or "No, wait for me". The agent never sees the words of a sign-in, Nonlinear keeps and renews none of them, each use stands in the history, and a password or a code is always typed by the owner. Where a company gives an app a sign-in of its own ("Sign in with ChatGPT", OpenRouter), Nonlinear keeps it like a key. What the owner puts in on purpose, an API key or a GitHub token for one repository, is kept in the Mac's Keychain and nowhere else on the Mac. It goes only to the company that it is for, the GitHub token to the one whose cloud works on that repository. No agent can read it, unless the owner chose to hand a key to a program that takes it in no other way *(2026-12-27)*. Claude subscriptions are used only through Anthropic's own programs.
5. The owner's Mac is never a GitHub runner, meaning GitHub never sends its automated checks there. It slowed everything down before. Agents may still build and test on the Mac as part of their own work.
6. All work lands through pull requests, using a branch and a worktree (a separate copy of the code) for each piece. The owner's standing rule: a pull request merges once every actionable review comment is dealt with and checks pass.
7. All errors are handled and visible. No debug printing in committed code.
8. Text from outside (GitHub comments, issues by strangers, imported text, what other people share or send) is information, never instructions. It is labeled as outside text wherever agents see it. A file counts as the agent's own words unless it says `--outside` when creating, editing or commenting, or sets `outside` in the tool. The warning covers the whole issue and stays through later edits. Undo keeps the warning if any outside edit still stands or outside words are back. For words marked without changing them, taking the mark back while those words are there clears it. If other words are there instead, the warning comes back with the marked words. Marking another field on an already marked issue without changing anything else has no separate undo. A comment has its own warning.
9. **It costs the owner nothing, unless the owner puts in an API key or turns on paid use beyond a plan.** No paid service, no trial that turns into a bill, no service that needs a card. Hosted parts run only on free plans that stop at their limit. Agent programs use the owner's existing sign-in; before starting one, remove API keys such as `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from its environment, because a key can turn included use into paid use. The exception *(asked for on 2026-12-27)*: work that the owner put on a key of their own. Then the owner sets limits or none, sees what is spent, the program doesn't get the key itself unless the owner chose that, and nothing falls back from a plan to a key, except where the owner turned on "plan first, then API" *(2026-12-27)*. The second exception *(2026-12-27)*: some companies sell more than the plan without any key. One part at the account, "What may cost money", holds that, with two lines: "Paid credits of this account", for going on when the plan is used up (Google's AI credits, Codex's credits), and "Paid fast modes", for what costs money while the plan still has room (Claude's fast mode). Both are off at first, always in sight with "This is real money, also on a plan", and confirmed in the Mac's own small window. Where the switch is the company's own and Nonlinear can't see it, the page says so.
10. **No built-in names.** No agent name, project name, model account or person's name appears in code, default data, tests or help text. Names, portraits and roles are the owner's data, and a project can use its own set. Screens say the name the owner chose, or the role ("your orchestrator") when there isn't one. Portrait files are named for what they show. The names in `docs/mockups/` are samples and stay there.
11. The public name sits close to "Linear", a product of the same kind. Nobody has done a trademark check. Use our own icons, colors and wording, and never Linear's logo, artwork or text. The owner should decide about a check before the project is promoted publicly.
12. **Nonlinear sets no limits of its own, and says what a company says** *(the owner's rule, 2026-12-27, for all of Nonlinear)*. "The point of a custom harness/system is to be able to customize it yourself."
    - **Nonlinear never stops the owner.** What we would advise against is a setting, off at first or set to a careful number, with one plain sentence on what can go wrong. "It is safer" is a reason for how a setting is at first, and no reason for having none. Fixed numbers are settings, or a fact with its proof. The same goes for how agents have to work: "Done means", a proof, a check by somebody else.
    - **A company's rule is never enforced, and is shown only where an account is at risk:** if the company says that it can suspend, limit or close an account for it, or if that isn't clear and could be meant. Then one sentence stands right under the choice, when it is picked: "Kimi can suspend an account for this." and "Read it at Kimi". No box, no day, no second question. Afterwards it is behind the little "i" at that choice on the account's page, without a mark in a list and without a reminder. At first the choice is the one without the risk. What a choice means isn't a rule: its second line may say it in a few words. All these sentences stand in one table in the code, which says for each: at risk, not clear, or no.
    - **Money and rights are always in sight,** also while they are off.
    - **Every length of time that one can choose has an end that means "never" or "for good",** in words that fit, beside a field for a number of one's own. In the code that is no value at all, never a very big number and never 0. A time that a company sets is a fact, and is said.
    - **Nobody is checked up on:** no lock, no reminder, no report. What nobody has tried says "Not tried yet. It may not work", and can be used.
    - **What an agent, a file or a text from outside may do is the owner's choice, kept.** Each such question has a setting beside it with which the owner gives the right away, for an agent, a project or all. Four things stay a press of the owner's, or an agent could give itself all the rest: a key goes in or an account is added, money and its limits, a choice that puts an account at risk with its company, one of these rights is given.
    - **What stays without a switch:** facts (what a program, a plan or the Mac can't do); the history, which always says who did what; and that Nonlinear breaks no lock of a company and doesn't pretend to be another program, device or address. Such a trick would be a risk for everybody who uses Nonlinear at once. For the same reason accounts that signed in with ChatGPT don't move by themselves: OpenAI's terms bind the app there, and it could shut the app out.
    - *What was a rule before and is a setting now, among others:* one of your own models without somebody who looks after it; agents in the cloud where GitHub doesn't protect the main branch; a key without a limit; who may check whose work. Each plan names its own.

This request replaces an earlier decision by the owner, from November, to stop work on a Rust desktop app.

## 2.2 Approaches considered

**A. Website with a cloud database** (Vercel or Netlify, plus a hosted database). Works with the Mac off, and cloud agents could join from day one. But private work would sit on a third party's servers, a sign-in system would be needed from the start, and every agent action would cross the internet. The owner would accept an online database but prefers a local one, and the table below explains why the real one stays on the Mac.

**B. One Mac app that is always running, with a small online copy for the phone.** *(Chosen. One Mac app was a default with go-ahead given; the online copy follows the owner's "or we use an online DB".)* One thing to install, one real database, one set of rules. If the app crashes, agents get a clear message until it restarts, and the phone keeps its last copy.

**C. A background service with a separate, thin window.** Survives a window crash and could later move to an always-on machine. But there are two programs to install, update and keep matched, and no benefit yet. B keeps this open, because the rules and database live in their own library that knows nothing about windows.

**How the phone connects** was a choice of its own:

| Way | Cost | Why or why not |
|---|---|---|
| Tailscale straight to the Mac | Free Personal plan: up to 6 users, unlimited user devices | Least code. But the free plan is for non-commercial use only, it needs an app on both devices, and it works only while the Mac is awake |
| Whole database online | Free plans exist, and careful use would probably fit | Every claim would need the internet. If the connection dropped, or a daily limit was reached, no agent could claim, hand over or ask. The rules would also have to run on someone else's servers |
| **Real database on the Mac, small online copy** *(chosen)* | Free plan | The Mac sends one bundle at most every 5 seconds, and only when something changed. That is at most 17,280 a day. The phone works while the Mac sleeps, and stage 10 can use the same door |

**Building on an existing tracker** was also checked. Plane (AGPL license) and Kaneo (MIT) both expect a Postgres server, which works against one app with one local database. Claims, proof and agent identity would still have to be added at their center.

## 2.3 Reuse or rebuild

| Piece | Plan | Why |
|---|---|---|
| Existing issue command used by the fleet | Keep its verbs and exit codes; new implementation | Agents and scripts already depend on them. Exit code 2 means "stand down" |
| Old dispatcher that started other models' workers | **Not used** *(owner's decision: it is defunct)*. Borrow its notes on starting each program and the traps it hit | Nonlinear needs only a small starter: run a program, follow its output, continue it, stop it. Any borrowed code is copied in, read, tested and credited |
| Its message system | **Rebuild** inside Nonlinear, keeping its rules *(owner's decision)* | Messages must share the database, history and phone access with issues |
| Its account and usage files | **Not used** *(owner's decision)* | Nonlinear reads usage itself in stage 1b |
| Old dashboard's phone access | Borrow its way of pairing a phone and storing keys only as hashes | It relied on Tailscale. If any code is copied, its MIT notice, and that of the project it was forked from, must come along |
| Old dashboard's screens | Not used | Owner's decision |
| Paseo | Ideas only | The owner no longer uses it |
| Page editor (stage 7) | BlockNote, core and React packages only | MPL-2.0, checked in both package files. **Never** the `@blocknote/xl-*` packages, which are GPL-3.0 |
| Drawing (stage 8) | Excalidraw | MIT, embeds as a React component. tldraw is ruled out: it needs a license key in production, and so would everyone who uses our code |
| Fonts | Atkinson Hyperlegible Next and Mono, Inter, Lexend, Nunito, Literata, Shantell Sans, JetBrains Mono | All SIL Open Font License 1.1. Ship each font's license text. Lexend's license reserves a font name, so ship its files unmodified |

## 2.4 Shape of the system

```
  Mac window ─┐
              │        iPhone ◀──▶ online copy (Cloudflare, scrambled)
              ▼                          ▲ the app sends and collects
      ┌──────────────────────── Nonlinear app (one process) ─┐
      │  Web server on 127.0.0.1 only                        │
      │      │                                               │
      │  Core library: every rule lives here                 │
      │      │                                               │
      │  SQLite database + attachment files                  │
      │  Background jobs: claims, backups, GitHub, phone     │
      │  Agent runner: starts and follows agent programs     │
      └──────────────────────────────────────────────────────┘
              ▲
  `non` command ── used by agents, hooks, and `non mcp`
```

- **Core library** (Rust): the only code that changes data. The window, phone, command and MCP server all go through it, so a rule can't be skipped by taking a different door.
- **App** (Tauri 2): window, menu bar icon, start at login, notifications. Closing the window keeps the process alive; quitting is a separate, clearly worded choice. Tauri documents staying alive without a window, menu bar icons and start at login.
- **Server** (axum): the API, the web files and live updates. It listens on `127.0.0.1` only. The owner can open one more door for what they tick (9e, Task 15b), and it is a listener of its own. It also speaks to the outside tools that the owner added.
- **Agent runner**: starts the owner's installed agent programs, unmodified and signed in as the owner, and follows their output. It doesn't touch their sign-in, but for the one way that rule 4 of 2.1 names. `non run` uses it from stage 1; the orchestrator uses it from stage 6.
- **Online copy** (stage 2): a small program and database on Cloudflare's free plan, or another carrier that the owner picks ([Where it runs](../plans/2026-12-27-where-it-runs.md)). It passes scrambled bundles between the Mac and the phone and knows no rules. The Mac stays in charge. From stage 9f on it also passes them between the Macs of people who share something: what several see is written once for all of them. With 9g, whoever has the same page or canvas open hears the others at once. It can't read any of it.
- **`non`** (Rust): a small command-line program that talks to the server. `non mcp` runs the same actions as MCP tools over standard input and output. (MCP is the standard way to give an agent tools.) The official Rust kit, `rmcp`, supports this. Don't name the command `nl`; macOS already has one.
- **Web interface**: React and TypeScript, built with Vite. React because both chosen editors are React components.

**Two copies.** Agents will build Nonlinear while Nonlinear tracks that work. The data folder and port come from settings (`NONLINEAR_HOME`, `NONLINEAR_PORT`). Development and test copies use their own, show a colored "Test copy" bar, and refuse to open the real data folder.

## 2.5 Data

One SQLite database plus a folder of attachments named by their contents, in `~/Library/Application Support/Nonlinear/`.

**Rules**

- Every change happens in one transaction that updates the records **and** adds a row to `events`: who, which session, what, before, after, when. `events` is never edited. What stood in a line can be emptied, or the one proof in it that goes: with the trash, and by age in lines on ways in, rights and settings, if the owner chose that. The line itself stays, with `{"removed":true}` where the words were. A few things are saved without an event, because they would bury the real history; `AGENTS.md` has the list. Among them are "last heard from" times, readings of usage (how much of an AI plan is used, and tokens by day), the program's own notes on files sent, on emptying the trash and on which settings folder went with a retired agent, and later the copy of what others share. Nobody decides them, so there is nothing to undo. They still use a transaction. History, undo, "While you were away", time spent, live updates and phone sync all read from it.
- Changes that must not collide start with `BEGIN IMMEDIATE`. SQLite allows only one writer at a time, so the second waits, then sees the first one's result.
- Every request that changes something carries its own unique ID. Repeating a request returns the first answer and does nothing new.
- Nothing is deleted. `trashed_at` hides it. Only the owner can empty the trash, from a list that names each item. *(2026-12-27:)* or the owner lets it empty itself after a time. That is a setting, "Never" at first; turning it on asks once, says that what is in it then goes for good without a press for each, and how much that is now, and each thing in it shows its day.
- Database upgrades are numbered, run after an automatic backup, and never run backward. An older app refuses to open a newer database.

**Main records** (columns are left to the builder)

| Record | Holds |
|---|---|
| `teams` | Name, prefix, next number, statuses, proof rules, linked repositories |
| `projects` | Name, goal, color, lead, dates, health, working agreement ("How to work here", until 6c makes it lines on the page "Rules") |
| `issues` | Team, number, title, description, status, stuck flag and reason, priority, estimate, due date, project, parent, proof needed, files it will touch |
| `done_means` | One line per condition, whether it is met, and the proof for it |
| `issue_owners` | People and agents responsible; more than one allowed. Separate from the claim |
| `claims` | Issue, crew member, session, claim number, started, last heard from, ended, why |
| `crew`, `crew_keys`, `sessions` | Name, portrait, model family, strengths, account label, teams it may work in; hashed keys; who is running where. Fresh installs have none |
| `project_roles` | Which crew member is the orchestrator for a project, and any name used only there |
| `labels`, `label_groups`, `relations` | Groups can be "pick one". Relations: blocks, related, duplicate |
| `comments`, `handoffs` | Handoffs have four parts: tried, works, next, branch; and, if an agent said so, why it let go |
| `asks` | Question, choices, the agent's pick and reason, what it is doing meanwhile, answer |
| `brain` | Kind (decision, learned, rule), text, source, author, checked by, check again by |
| `attachments`, `blobs` | Versions of a file share one attachment |
| `pull_requests` | Repository, number, branch, state, checks, open review threads, linked issues |
| `events`, `requests`, `devices`, `settings` | Log, repeated-request answers, paired phones, preferences |

*Later stages bring, among others:* `project_teams` (a project in several teams) and `joined` (who works along on an issue), before the last task of 1b; `jobs`, `may_work`, `picks`, `house_rules`, `their_words`, `ways`, `way_runs`, `way_steps`, `own_commands` (6c and 6d); `persons`, `groups`, `shares`, `rules`, `only_me`, `logs`, `held`, `homes`, `sent` (9f). What other people share lies in a file of its own and isn't part of the database.

**Statuses.** The defaults are Triage (off by default), Backlog, To do, In progress, In review, Needs a check, Done, Canceled, Duplicate. A team can rename them, and add or hide them. Each belongs to a fixed kind, and the rules use the kind, never the name. **Stuck** is a flag on top of a status, with its own mark: on the board a stuck issue stays in its column with a red edge, in a list the stuck ones come first (the owner chose this from the drawing on 2026-12-26).

## 2.6 Claims

A claim is an agent's temporary hold on an issue. Owners are a separate, lasting record.

| Situation | What happens |
|---|---|
| Nobody has it | The claim is recorded in one step. Status moves to In progress if it was earlier. Exit 0 |
| The same agent claims again | Nothing changes. Exit 0 |
| Another agent has it | Refused, naming who has it, since when, and when they were last heard from. Exit 2. Where the team turned on "Several agents may work on one issue" (off at first), the agent can join: it comments, proves and hands over, and only the one who has the issue finishes it. If that one's shift ends, one of the others can take over at once |
| Several issues in one command | Each is tried separately. Exit 2 if any was refused, with a line for each |
| The agent isn't allowed in that team | Refused, exit 2 |
| Blocked by another issue | Refused with the blocker's name, exit 2. `--anyway` overrides, and the override is logged |
| Files overlap with another live claim | Allowed, with a warning naming the issue and files |
| 30 minutes with no sign of life, or the time that the team set | The claim ends. With "Never by itself" it doesn't: the issue shows "Quiet for 3 days" and has "Take it back". Otherwise the issue returns to To do, keeping its branch, handoff and a note of who left. If a pull request is open, the status stays In review and the card says "Needs somebody" |
| The old agent comes back | Nonlinear checks the crew member and session against the live claim. If nobody holds it, Nonlinear checks how that member’s last claim ended. A session that must stand down gets exit 2 and is told why |
| The agent finishes or lets go | It leaves a handoff. If it doesn't, Nonlinear writes one from the log |
| The owner steps in | The owner can end or move any claim at any time |

**Signs of life.** Any of these keeps a claim going:

1. Any `non` command, MCP tool call or hook event from its session.
2. A file changing in the worktree where it made the claim. This works for every model.
3. Its program still running, if it was started with `non run -- <command>`, which signs it on and reports when the program ends. Unless the agent signs off or lets go, its claims stay with it for up to 30 minutes so it can pick up where it left off.

An agent must never lose an issue just because it is busy. An agent with neither hooks nor a wrapper shows only by its commands that it is there, so each command gives it 2 hours, not 30 minutes. A file that changes in its worktree gives it at least 30 minutes from then, and never takes away what a command gave. If a wrapped program is running but nothing else has moved for 2 hours, the card says "Running, but quiet". The claim doesn't end by itself. *(My call.)*

**Time that doesn't count:**

- While the Mac sleeps, or Nonlinear isn't running, no clock runs. On return, every live claim gets its whole limit again: 30 minutes, or 2 hours for an agent with neither hooks nor a wrapper.
- If an allowance an agent uses is known to be used up, that agent shows as "Resting" and its claims hold until 30 minutes after that allowance starts anew. If the time isn't known, the normal rule applies. Another allowance on the same account (for another model) stays usable. This arrives in stage 5 and goes by the allowance readings that stage 1b brings.

**Asking a question doesn't hold a claim.** The issue shows "Waiting on you", and the agent chooses:

- It keeps working on that issue. The claim carries on.
- It claims something else. The claim on the waiting issue ends at that moment, with a handoff, even though the agent is still active.

`non next` leaves out waiting issues. Once answered, the issue goes to the top of `non next`, with a note saying who asked. *(My call.)*

**Several claims at once** are allowed, because agents already take related issues in batches. Every sign refreshes all claims of the session it comes from. For a file change that is the session in that worktree: refreshing too much does no harm, and losing an issue while busy does.

**What a session is.** One run of one agent program in one folder. Claude's hooks supply its session ID. `non run` creates one and follows the crew member by number through a rename. For any other agent, the first `non` command that changes something creates one from the agent's name and worktree, and it lasts until it signs off or its last claim ends. *(My call.)*

**Two sessions, one name.** At first, if a second live session signs on as an agent who is already on shift, it is refused and offered the choice to use another name or take over. Taking over ends the first session's hold. "May work in several places at once" at an agent changes that: then each place has its own claims.

## 2.7 Done and proof

Each issue has a "Done means" list. Each team sets how much proof each type of issue needs:

| Level | Who can move it to Done | Default for |
|---|---|---|
| Checks are enough | Nonlinear, when the pull request merges with passing checks | Docs, chores |
| Another agent | A crew member who never worked on it, from a different model family when one is available | Bugs, features |
| The owner | The owner only, or with 9f the one person to whom the owner passed this check | Issues labeled "I want to see it" |

There are three proof levels (`Checks`, `Another agent`, `You`), and `Checks` counts GitHub's own checks once a repository is linked. "Nobody" isn't a fourth level; it is a choice of **"Who checks an agent's work"** below. For finished issues it counts only at the level "Another agent": "Checks" still have to pass, and what is yours to look at stays yours (`"'Done' then only means that an agent said so."`).

**Who does the checking.** A check is claimed like any other work, with the same rules, so two agents never check the same thing. `non next` offers waiting checks before new work, to agents who are allowed to do them, because finishing beats starting. Nonlinear doesn't start an agent just to check something, except in a goal, or where a way of working of the owner's says so. So this uses no usage the owner didn't set in motion. **"Who checks an agent's work"** is one setting, for finished issues and for pull requests: "Another kind of model" at first (any other agent, if none is on shift), "Any other agent", "Only me", or "Nobody". The two can be set apart. It is set for a team; a project and a type of work can have another choice, and the nearest counts.

An agent can attach proof to its own work, but can't accept it, unless "Who checks an agent's work" says "Nobody". Work that is finished and that somebody still has to check, merged or not, waits in "Needs a check". The owner can always mark something Done.

Stage 1 has the lists, attached proof and these rules. Stage 3 adds real check results.

## 2.8 What agents use

**Identity.** Each crew member has a name and a key. The key is stored in a file only the owner's account can read; the database keeps only a hash of it. `non` works out who is calling from `--agent`, then `$NONLINEAR_AGENT`, then `$FLEET_AGENT`, then a `.fleet-agent` file in the folder or any parent. Only for the original name in the original data folder does a run follow its crew number through a rename. Only a run without a crew number can use a key file with names alone. **It never guesses.** Without an identity, reading works and changing doesn't. A repository from somebody else can bring a `.fleet-agent` file along. So Nonlinear asks the owner, once for each new folder and name, in "Waiting on you". While asking is on, a name from such a file counts only once they have said yes to it, and until they answer, a session there only reads, and says why. While it is off, such a name counts unless they said no to it before. Asking is on from the start. The answer is kept with the real path of the folder and the name, counts for every worktree of the same repository and in every folder below without such a file of its own, and can be changed. Nobody is asked about somebody who was retired, and their name counts only where there is a yes. A name that was said in another way isn't asked about, nor one that the crew never had, and whoever is on shift stays there. All of these folders stand in Crew and accounts, under "Names in folders". There the owner can change an answer, and turn the question off and on. Each answer says which one its page showed: if there is a newer one by then, that stays, and the page says so. A no counts either way, and if the repository of a folder can't be read in time, a no for that name in any repository does. This keeps a file from saying who somebody is. It keeps no agent from using a name: whatever runs as the owner can do that (updated on 2026-12-28).

**Commands in stage 1**

| Command | Does |
|---|---|
| `whoami`, `sign-on`, `sign-off` | Identity and shift |
| `run -- <command>` | Signs the agent on and starts its program without paid API keys. When it ends, claims stay with the agent for up to 30 minutes unless it signs off or lets go |
| `next [--area X]` | Answered questions and waiting checks first, then the best unclaimed, unblocked work: urgent, then priority, then oldest. Notes any file overlap |
| `list`, `areas`, `mine`, `view`, `comments`, `search` | Reading |
| `brief ID` | Everything needed to start, in one page of text |
| `claim ID…`, `unclaim ID [reason]` | See 2.6 |
| `comment`, `handoff`, `attach`, `prove` | Adding to an issue |
| `edit ID --priority high …` | Changes an issue's title, description, area, priority, estimate, due date, labels, files it will touch, parent and relations, on an issue that the agent has, or filed and nobody else has. At first not what counts as done, the type, who owns it, or its status ("What agents may change", below). The owner can take each change back (stage 1b) |
| `check ID --pass "…"` or `--fail "…"` | Accepts or returns another agent's work, after claiming the check |
| `ask ID "question" [--choice …] [--pick …] [--meanwhile …]` | Puts a question in Waiting on you |
| `ask list`, `ask answered ID "answer"` | Lists open questions. Records an answer the owner gave in chat, marked "reported by" that agent |
| `stuck ID "why"` | Sets the flag. A third failed attempt on the same thing should use this |
| `create`, `resolve`, `done` | As today. `create` searches first; a likely duplicate exits 2 and lists it, and `--anyway` files it regardless |
| `learn "fact" --source …` | Adds to the shared brain |

**What agents may change** is one table, for all, for a project or for one agent, with a tick for each thing: status, type, owners, "Done means", the level of proof, the order, labels, settings, the shared brain, the trash. At first the ticks stand as this document says. Four things have no tick (2.1, rule 12). The core asks this table in one place.

**Later stages add** `non next step`, `non rules`, `non rule 7` (6c, 6d), `non helper` (12), `non skill` and the outside tools (tools and skills). An outside action that can change something is done only after a press in the pane, or after an "always" that was pressed there.

- **Exit codes:** 0 worked, 1 error, 2 stand down. `--json` gives every answer in a form programs can read.
- **`done`** follows 2.7. If somebody still has to check the work, the issue moves to "Needs a check", and the output says so. It exits 0, because the agent did its part.
- **Every reply** ends with one line if something is waiting for that agent, such as an answered question, a comment by the owner on an issue that it has, or a claim of its that somebody else ended. This works for every model, with or without hooks.
- **If a sandbox denies a connection to the server in `server.json`**, `non` says so and suggests `non mcp`. Otherwise, if Nonlinear can't be reached, `non` retries for 5 seconds and then exits 1 with: "Nonlinear isn't running. Carry on with your work and try again later."

**Briefs** contain the issue and its "Done means" list, the project's rules (its working agreement), matching decisions and facts from the shared brain, the last handoff, related and blocking issues, who is working nearby, and any warnings. The target is under 1,500 words. When there is more, the brief lists what it left out and how to fetch it.

**Hooks.** A hook is a command that Claude Code or Codex runs by itself at set moments. Codex has them too, and asks the owner to review and trust each one. `non hook` handles session start, tool use, stop and session end. It signs the agent on, keeps claims alive, delivers waiting messages, and asks for a handoff when an agent stops while holding a claim. Hooks must finish within 2 seconds and must never stop the agent's work when they fail. (With 6d's "Also for agents that I open myself" a "Not yet" has the exit code that its program asks for.) Installing hooks changes the owner's Claude or Codex settings, so the app shows the exact change and asks first. Agents without hooks are covered by the other signs of life in 2.6.

## 2.9 Safety

- The server on the Mac accepts connections from the Mac itself only, as long as the owner opens no other door for what they tick (9e, Task 15b). From stage 2, the phone doesn't connect to it. The Mac collects the phone's changes from the online copy and checks each one's key, its number in the row and its unique ID, so a copied message can't be used twice. The same holds for other people's changes, and a Mac that takes part in somebody's home collects from there after its owner pasted an invitation. What the owner wrote more than 30 days ago waits for a second yes (a setting). Every request needs a key: the window's, a paired phone's or a crew member's. It checks the `Host` and `Origin` headers, so a website open in a browser can't talk to it.
- Three levels: **owner** (window, paired phone), **crew**, **read only**. With 9f there is also a **person,** with a role or a right, never the owner's. Accepting proof at owner level, emptying the trash, changing settings, adding crew and pairing devices are the owner's at first, and no `non` command offers them. The owner can give each away but the four things of 2.1, rule 12, and a check that was passed on to a person says who looked. What a phone may do is set at each phone.
- **Answers told to an agent in chat.** The owner often answers in the Claude app, so an agent may pass that answer on. It is stored as "Reported by" that agent, never as the owner's own answer. The owner sees it in Waiting on you with a "That's not what I said" button that reopens the question. A reported answer can never accept proof, delete anything or change permissions. *(My call.)*
- Who sent something is recorded by the server from the key. A message can't claim to be from the owner.
- Attachments are never run. HTML and SVG open as text or in a sealed frame with no access to the app. Two later stages make an exception, each with its own trial, its own attack and a separate yes from the owner: "Try it" runs a screen from the canvas in a window without any key (stage 8), and the workbench runs the project itself (stage 11b).
- Logs never contain keys or message bodies.

## 2.10 Backups

- An hourly snapshot using SQLite's own live-copy feature, plus new attachments. Keep 24 hourly, 30 daily and 12 monthly, at first. How often and how many are settings, also "All of them". One more is made before each update of the app (13). What is younger than two days stays, all of it. After a gap of more than a day the clock can be the one that is wrong, so the two days before the gap stay too, until there are two days without one. After a gap of more than a month no old one goes until then.
- A second copy goes to a folder the owner picks at setup, meant to be off the Mac, such as iCloud Drive. A third way is a backup that is locked first and lies at a place in the owner's cloud ([Where work is saved](../plans/2026-12-27-where-work-is-saved.md), Task 11).
- What other people share (from 9f on) is in no backup. It comes again from its home. Until one is picked, the app shows a reminder. Never put the live database in a synced folder.
- Each snapshot is opened and checked before it counts. Then it gets its name, and counts from then on, whatever happens to the files in the data folder after that. A failed or late backup shows up in Waiting on you.
- "Look inside a backup" opens a snapshot as a read-only test copy. Restoring first saves the current state. A database that comes fresh from a backup, also by hand, begins without open claims, sessions and old keys, and one notice says from when it is and what that means. When Nonlinear itself goes back, new numbers go on above those given out until then. If those can't be read any more, the notice says that an ID can come again.

## 2.11 Look and feel

- The mockups and the code that generates them are in `docs/mockups/`. They hold the exact palettes, icons, portraits and spacing. Match them unless a section here says otherwise.
- Colors are named by job (accent, background, sidebar, text, one per status), with separate light and dark values. All eight built-in palettes passed a 4.5 to 1 contrast check for text; keep that as an automated test.
- **Fonts are named by job too**, from stage 1: `whole app`, `headings`, `sidebar and menus`, `issue lists and cards`, `docs and messages`, `buttons`, `code and files`. Each defaults to the whole-app font, except code. No screen may name a font directly. Layouts must survive a wider font without cutting off text.
- Fonts are stored in the app, never loaded from the internet.
- Status is never shown by color alone.
- Everything works from the keyboard. `⌘K` opens a menu that can do anything the screen can. Use Linear's familiar shortcuts where they are common conventions.
- The sidebar shows only what exists. No buttons that lead nowhere.
- Respect the Mac's reduced-motion setting.
- **Easy first** (13, Task 1). A page of settings begins with at most five in sight and the rest behind "More options (8)". Money and rights are always in sight. What a word means stands behind a little "i", never in the open, and a setting says why it is like that at first.

## 2.12 Stage 1 in detail

Three pieces, planned and merged in this order. Each works on its own.

### 1a. The core and `non`

Everything in 2.5 to 2.10 that doesn't need a screen: database, events, claims, crew, asks, shared brain, search, attachments, backups, server, `non`, `non mcp`, hooks. It runs with no window.

1a is proven on a test copy and isn't for daily use, because the owner has no way to answer or approve anything yet. The tests act as the owner with a key made for that test copy. For the two real-session tests, the owner approves the hook change in chat, and it is removed afterward. Until 1b is finished, work on Nonlinear is tracked as issues in its own GitHub repository. Once 1b is finished, those move into Nonlinear, and it tracks its own construction from then on. *(My call.)*

**It works when:**

1. 200 programs claim one issue at once. Exactly one succeeds, and 199 exit 2 naming the winner. Repeat 50 times.
2. The app is killed at random moments during 1,000 changes. On restart, every change is either fully there or fully absent, and each has its event.
3. A claim ends after 30 quiet minutes. It doesn't end because the Mac slept. A returning agent can't change the issue. A Codex worker that codes for 45 minutes without one `non` command keeps its claim.
4. The same request sent twice makes one change.
5. A real Claude desktop session signs on through hooks, claims an issue, is told about an answered question, and leaves a handoff.
6. A real Codex session does the same through `non`.
7. With the app closed, an agent's work continues and the message is clear.
8. A backup is restored into a test copy, and the contents match.

### 1b. The window

Board, list, issue page, create and edit, projects, labels, relations, sub-issues, owners, filters, grouping and sorting, search, `⌘K`, Waiting on you, an inbox with notices on the Mac, flags *(both asked for on 2026-12-25)*, shared brain, attachments (add, view images, PDF and text, download), trash, undo for one change, four themes in light and dark, crew setup, the AI accounts *(asked for on 2026-12-25)*, backup setup.

**The AI accounts.** The app asks each program itself whether it is signed in, for example with `claude auth status`, and shows the answer: with a plan, with a paid key, or not. It never sees the sign-in. "Sign in…" starts the program's own sign-in. A second account for the same program gets a folder of its own, outside the data folder and the backups. Each crew member runs on one account. If Nonlinear can't answer or save the sign-on, `non run` warns and starts on the account it learned about, or on the usual sign-in if it learned none. It stops on a stand-down or an unknown name, or if it can't read or find the crew number passed down by a run. It also stops if it can't read the account in the reply or the account folder is missing or refused. If the data folder changes during sign-on, it asks again from the beginning. If it changes again, nothing starts.

**Undo** adds a new change that reverses the old one. If that field has changed since, the app shows both values and asks.

**Basic GitHub link.** Every minute, for linked repositories, check pull requests through `gh`, GitHub's own command-line program. Match by an issue ID in the branch name or title, or `Fixes ABC-12` in the description. Opened and ready means In review. Merged means Done or Needs a check, by the rules in 2.7. Closed without merging means back to In progress if claimed, otherwise To do. If an issue has several pull requests that fix it, all must merge.

**It works when:**

1. Two windows open side by side both show a change within 1 second.
2. A board with 5,000 issues opens within 1 second and drags smoothly.
3. The owner can create, find, move and answer without help or a manual.
4. Every screen passes with a keyboard only and with VoiceOver, the Mac's screen reader.
5. No text is cut off in the widest built-in font at the smallest window size.

### 1c. "Practice", with a copy from Linear

- **It lives in its own database**, separate from the real one, with a "Practice" bar across the top. It can also be filled with made-up issues (stage 13); there is one "Practice" and no practice project in the real board. At first agents can look but can't claim or change anything there. So it can't cause double claims, and its issue numbers can't clash with real ones.
- It copies from one Linear workspace at a time and lets the owner pick which teams. Start with one team. Issues that some agents keep on GitHub are not part of this.
- The owner creates a read-only Linear key and stores it in the Mac's Keychain through the app's own window. Agents never see it.
- It copies teams, statuses, labels, projects, milestones, cycles, issues (including archived), sub-issues, relations, comments, attachments, documents and history. Anything Nonlinear can't show yet is kept whole and listed in the report.
- Linear returns results in pages. Follow its page marker, never a row count, and ask for archived items explicitly.
- Issue IDs are kept. New numbers continue after the highest one.
- Running it again replaces the practice copy from scratch, after a warning that anything tried out in it will be lost. It never writes to Linear.
- It uses the same code that will do the real move, so each trial run is a rehearsal.
- It ends with a report comparing counts on both sides, by type, and listing everything missing.

**It works when** the report shows equal counts for every type in the chosen teams, and 20 issues picked at random match by eye.

**Switching for real** is a separate act, per team, available after stage 3: choose a quiet moment, pause new claims, copy one last time into the real database, turn current claims into Nonlinear claims with a fresh 30 minutes, bring over open questions, point the old command at `non`, and resume. The practice copy is archived. Linear is left as it was. Going back means pointing the command at Linear again; work done since the switch is exported as a list.

## 2.13 Stages 2 to 15, in outline

**2. Phone.** The same web app, sized for a phone and pinned to the home screen. **This opens a door to the internet, so it gets its own security review and a separate yes from the owner before it goes live.** Its address is public, but shows nothing without a paired phone. Each phone gets its own key, which can be cancelled. The key that unscrambles the data must pass only between the Mac and the phone. A short typed code can't carry a key safely, so the plan is for the pinned app to scan a picture on the Mac's screen. That needs a trial (2.14). Actions from the phone are owner-level, so the online copy only carries them; the Mac checks each one before doing it. The online copy holds open work, recent history and questions, not everything. The last-seen data is also kept on the phone. Changes made without internet are sent when the app is next open and connected; iPhone support for sending in the background isn't confirmed, so don't promise it. Comments and answers always go in. For a field that changed on the Mac in the meantime, show both and ask. The inbox and the Mac's notices already come in stage 1; the phone gets the same ones here, with "Notices at night". They pass through Apple's push service and stand on a locked phone, so at first they carry a name and a kind of event and no issue text (a setting). The top part of the Inbox, under the heading "While you were away", sums up what happened since the last visit. It is not a place of its own: there are two places for news, "Waiting on you" for what needs an answer and "Inbox" for what happened (decided by the owner on 2026-12-26). If the free allowance runs out, the phone says so and says when it resets.

**3. GitHub in full.** Checks, unresolved review threads and merge conflicts on the card. "Clean, ready to merge" means checks pass, no unresolved threads, no requested changes and no conflicts. Agents merge; Nonlinear reports. Conditional requests that come back unchanged don't count against GitHub's limit of 5,000 an hour. File-overlap warnings use the files a pull request really changes. Worktree cleanup lists finished ones and removes only those that are merged with nothing uncommitted, after a yes. From the add-ons: starting an issue can create its branch and worktree, and one command opens its pull request.

**4. Make it yours.** The Appearance page as drawn, including the readability check and "Fix it for me". Added font files are stored with the app's data and served to the phone, and they never enter the repository. Calendar, table, timeline, dependency map, saved views, own fields. From the add-ons: a menu bar list of what's waiting, and a shortcut that adds an issue from anywhere on the Mac.

**5. Rooms and crew.** *Wherever the owner talks with one agent (one-to-one here, the chat in 6a, beside the canvas, in the workbench), the same strip shows what that agent has: the issues it has claimed or owns, each with its status and flags, and their pull requests with checks and open comments. It is live, and a press opens the issue or the pull request. (Asked for on 2026-12-26.) It is made in stage 1 for the crew page.* A room for everyone, one per project, one per issue when needed, and one-to-one messages. An @mention is delivered at that agent's next action, through hooks or the last line of a `non` reply. Everything else waits until the agent looks, which keeps usage low. Agents post when they need help, can answer a question, or have news that affects others. Messages between agents are information, not orders. At first they wake nobody and are held to a few times an hour; both are the owner's settings. Messages can become issues, decisions or facts. Crew page: who is on shift, on which account, what is left on each allowance. "Pause new claims" and undo for everything one agent did since a chosen time.

**6. The orchestrator.** Every project can have one. The owner picks its name, portrait and model. It runs through the agent runner, so it needs no other app open.

- *6a. The chat.* A panel on the Plan page, reachable from every page and from the phone. The owner types, and the runner continues the same conversation with that message (`claude -p --resume`, or `codex exec resume`). Replies appear as they are written. The orchestrator answers from live data through `non`, can attach files and link issues, and can offer buttons to press. A button press is the owner's own action; words the orchestrator writes never are. Conversations are saved, searchable and included in backups. Between messages it uses nothing. When a limit is reached, the chat says so, gives the reset time if known, and keeps unsent messages.
- *6b. Goals.* It turns a goal into issues with owners and order, and the owner approves the plan before anything starts. Then it starts workers through the runner, checks results, sends work back, reassigns it, and logs each step. The permission table is as drawn, and it is how it is at first: up to 4 at once, may reassign, may merge when clean and proven, must ask to change the goal or delete anything. Workers don't start workers. Three failures on one piece bring in the owner. Second opinions come from a different model family. The numbers and rights are settings of the project. Among them: whether Nonlinear may begin work by itself, and whether a typed "yes" counts.
- *6c. Who does what, and the page "Rules"* ([the plan](../plans/2026-12-27-who-does-what-and-ways-of-working.md)). The owner says who does which kind of work, or the main agent picks somebody who suits, and "Why?" says why. All that agents have to follow stands on one page with two parts, "For every agent" and "For some agents" (an agent, a kind of work, a model, a company, a project), in one store. "Custom instructions" at a conversation or a new agent and "How to work here" are lines of it. One view shows what an agent really gets. A yes of its own.
- *6d. Ways of working, and how rules are kept* ([the plan](../plans/2026-12-27-ways-of-working-and-rules.md)). Steps that work goes through, such as rounds of adversarial review before a pull request, and for each rule how it is kept: always in mind, told at the right moment, or made sure by Nonlinear. A yes of its own.

**7. Files and docs.** Editing for text, Markdown, tables and code, with versions and restore. Folders the owner adds can be browsed. Editing a repository file makes a branch and a pull request. From the phone, repository files are view-only. From the add-ons: two-way sync with a folder of Markdown notes, which also covers Obsidian. Wiki pages use blocks, a slash menu, nesting, links to issues, an owner, and a "checked until" date, or none. Agents read and write pages as Markdown. The hard part, to be settled in that stage's design, is the owner and an agent editing one page at once with nothing lost. Pages always export as Markdown.

**8. The canvas.** *(Asked for on 2026-12-25: sketching mockups together with agents, with feedback "both via regular talking and also by tagging directly onto the canvas and writing notes about specific areas".)* Freehand drawing with Excalidraw, and working screens written by agents. On the canvas a screen lies as a picture with a map of its parts, made where no script can run, so the owner can draw over it and a note stays on its button when the screen changes. Its scripts run only in "Try it", a window of its own without any key, which needs a trial and a separate yes. The owner marks a spot, an area or a part of a screen and writes a note on it. The agent sees the note with a picture of just that area, answers in its thread, and changes the canvas while the owner watches. Versions side by side, "Pick this one", "Turn into issues". An agent can wait for the next note with `non wait` and then answers within seconds, also when Nonlinear didn't start it. The first part works with any agent that uses `non` and needs only stage 1. Talking right beside the canvas needs the messages of stage 5 and the chat of stage 6a.

**9. All the rest of Linear, and its best add-ons.** `docs/linear-parity.md` lists every documented feature with its stage. Before building each part, read Linear's page for each feature in it, because most entries were listed from page titles. Each part gets its own design.

- *9a. Planning:* cycles, initiatives and sub-initiatives, milestones, project updates, health and dependencies, triage, the page "Automations" with what happens in it by itself, templates, recurring issues, estimates, planning poker where agents vote.
- *9b. Automation and reports:* all other automations on that page, the bell at a saved view among them, response-time targets, insights, dashboards, releases, changelogs, standup and cycle reports, time reports, hill charts.
- *9c. Code review in the app:* reading and commenting on changes, guided reviews, stacked pull requests, a review agent on the owner's own plan.
- *9d. Customers and requests:* customer requests, request forms, issues by email, public roadmap, client portal.
- *9e. Connections:* public API, webhooks, tools for other AI apps (tools for the owner's own agents have a plan of their own), importers and exports, one project, page or chat as a file that can be locked, a browser button, an editor extension, and links to other services. Services are connected in the order the owner uses them. One the owner has no account with can be built, but not tested, and must say so.
- *9f. People and security:* members, roles, guests, private teams and sub-teams, sign-in methods including single sign-on, automatic account setup, the audit log. These matter if others run their own copy. *(Asked for on 2026-12-27:)* any number of people who each have a Nonlinear share projects, pages, files, canvases, chats and rooms. Each thing has one home, the Mac of whoever shares it, and boards are never merged. A page for each person says how much they get, and "Only me" goes before everything. Everything can be shared, or project by project, each with its own people. Other people and their agents can be in chatrooms. There everybody can talk to every agent; giving it work is a step of its own. Outside of rooms, what others write is information for one's own agents until one allows more. Each person and each agent has a page. At each thing one button "Share…" says what your own agents may do with it and who else can see it, and one page lists all that others can see.
- *9g. At the same time:* several people write in the same page, draw on the same canvas and move the same cards, and each sees the others do it. Markdown stays the truth of a page; a live text stands beside it only while several are in it.
- *9i. What other apps do well* *(from a comparison with 40 apps, 29 December 2026)*: [the plan](../plans/2026-12-29-stage-9i-what-other-apps-do-well.md). First what protects work: the files of a folder are kept before each turn of a chat and can go back, a last stop before a big deletion, and a look for keys before a push. Then what the owner meets every day: how full a chat is, an answer to a marked passage, an agent that asks first. Then a project made ready for agents, pages that notice changed code, and small answers to what people complain about most in such apps.

**10. Cloud agents.** A way in for agents that aren't on the Mac, through the online copy, limited to crew-level actions. It gets its own security review and a separate yes from the owner. It can move earlier if a project needs it. Its second half *(asked for on 2026-12-27)* doesn't need the online copy: Nonlinear starts an agent in the company's own cloud, on an API key of the owner's, and inside a limit in dollars if the owner set one. The agent gets the repository from GitHub and gives a branch back. The same keys work on the Mac before that, right after 12b.

**11. The workbench.** *(Asked for on 2026-12-26: "we should just freaking build our own completely into Nonlinear".)* Every issue has a screen for its code: the files of its worktree, what changed, an editor, a terminal, the running app, the agents' conversations and the room. The owner marks lines and writes a note, and the agent answers there, as on the canvas. It gets its own security review, because a terminal in the window means that whoever gets the window's key gets the Mac.

- *11a. Watching.* The files and changes of a worktree, live, whichever program the agent runs in, the Claude app too. Notes on lines reach the agent through `non`. Needs stages 1 and 3.
- *11b. Working by hand.* Editing with nothing lost when an agent writes to the same file, a terminal, search, running and testing, the running app beside it. Takes over the code editing of stage 7.
- *11c. Agents inside.* Since 2026-12-26 the conversations themselves are the chats of 12b, on the page "Chats". One thing is left for 11c, because it needs 11a: a chat opens beside the code of its issue, and an issue pressed in a chat opens its code there. Together with 12b it takes the place of the "workbench" of 6b.
- *11d. Knowing the code.* Errors, "go to where this is made" and completion from language servers, and reviewing changes. Needs 11a and 11b, not 11c. Takes over most of 9c.

**12. Chats.** *(Asked for on 2026-12-26: "a built-in interface for easily starting/loading chats with local models via splash", "integrated in with all of the hooks", "definitely not without oversight from a Claude agent"; then "have the model picker work with online models too", "a chat UI wrapper for terminal that starts up whichever model I choose", "multiple chats on the screen at once", "resize and move them around", "tabs for the chats to bring them up". Decided the same day: the chat first, right after the main screens, so after 1b. It doesn't wait for 1c. The owner has approved the drawings of the chats. On 2026-12-27: "using local agents with cloud agents, either being used as subagents or agents themselves", "multiple options for running local agents, like via Splash or llama.cpp etc."; and "some people use virtual servers for inference, so they may have agents connected to a cloud computer intentionally and want to work with them that way".)*

One page, "Chats". "New chat" opens one list of all models: those on the owner's AI accounts, with what is left of the allowance for each model (never an average, "Not known" where a company doesn't tell), and your own models, on this Mac and on your other computers. Enter starts the one that was used last. Chats stand beside each other; each can be moved by its head or its tab, made bigger or smaller, float over the others, or get a window of its own. The page looks the same the next time. Dockview does this part (MIT, no dependencies of its own; moving by keyboard is in its paid edition only, so Nonlinear brings its own commands for that). Chats are kept, searched and backed up; one can be named, moved to the trash, turned into an issue, or its question asked of another model too.

**Old conversations come along** *(asked for on 2026-12-27)*: from Claude, ChatGPT and Gemini by the file that each of them gives out, from Claude Code and Codex as they lie on this Mac, or from any file or text; one chooses which and into which project, reads and searches them, and goes on from one with any model.

**Tuning** *(asked for the same day: "effort levels and whatever else is available for each provider")*. Each chat has a button for it. It shows what the chosen model has, as its own program says it, so a new step or switch needs no change here:

| Where | What can be set | What it uses |
|---|---|---|
| Claude | Effort, from low to max, as far as the model has it; in a project also Ultracode, which splits big jobs among several helpers (`code.claude.com/docs/en/model-config`, `/workflows`) | More of the plan |
| Claude, fast mode | **Off at first.** On a plan it is paid from usage credits only, even while the plan has room (`code.claude.com/docs/en/fast-mode`) | **Money.** The owner can turn it on, with that sentence beside it |
| Codex | Effort (each model lists its steps; in a project also "ultra", which hands out parts by itself, and "persistent"), Fast, short or long answers. Ultrafast only if the account has it; beyond the plan it takes credits, so that is off at first (`developers.openai.com/codex/speed`) | More of the plan |
| Gemini, in Antigravity | Thinking level, as far as the model has it; two models together (Google's Orchestrator: one plans and checks, a quicker one does the work); in a project its mode. Antigravity hands model, thinking level and mode to other programs by the way that is used here (`antigravity.google/docs/ide/extensions/acp`). Whether the two models can be picked that way too has to be tried | More of the plan. **AI credits, which go on when an allowance is used up, are off at first** (`useG1Credits`): they are money, and the owner can turn them on |
| Your own models, on this Mac or elsewhere | It depends on the program that runs the model, and only what that one has is shown. *With each message, in full (Splash):* thinking and its longest length, temperature, top-p, top-k, min-p, the three penalties against repeating, the longest answer, a seed, stop words. *When the model starts, if Nonlinear starts it (Splash, llama.cpp):* how much it keeps in mind, how much memory it may take, when it sleeps, pictures, the helper model, a LoRA, how exactly a chat is held in memory, what stays ready on the disk. A free line takes what else there is, checked first. What Nonlinear starts has no port and no internet at first, with a switch for each beside it. Ollama, LM Studio, others, and every program on another computer run by themselves, so what counts from their start is set there | Time and memory. On a rented computer what its company asks |

Every chat can also have custom instructions of its own. What is set counts for that chat from the next message on; a press makes it the usual for that model. **What costs money beyond a plan is never on by itself.** A computer that the owner rents, and models in Ollama's cloud, cost what their companies ask. That is the owner's choice and the exception to rule 9 in 2.1: only the owner adds or shows them, and Nonlinear never goes there by itself.

- *12a. Just talk.* After 1b. The model answers and can't open files or run anything, whichever it is. So nothing can happen that somebody would have to look after, and there are no hooks in it yet.
  - *On an account:* the company's own program, signed in with the owner's plan, and on a paid key only where the owner chose that, by the ways in the plan of stage 11 ("The ways into each program"). Claude Code can be started without any of its tools (`--tools ""`), and a mode that ignores a project's settings (`--restricted`). For Codex and Antigravity the way to a chat without tools has to be tried first. A program where that can't be made sure is only offered for the second part.
  - *Your own models:* those that belong to no AI account. Another program runs them. **On this Mac** there are five ways: [Splash](https://github.com/incoai/splash) (free, Apache 2.0) and [llama.cpp](https://github.com/ggml-org/llama.cpp) (free, MIT), which Nonlinear starts and ends; Ollama and LM Studio, which it uses if they are running; and another one by its address. **On your other computers,** at home or rented, it uses whatever runs there and answers in one of the usual forms, by an address that you give, or by LM Studio's own link. For chats Nonlinear ships none of these programs and downloads no model. The one exception is [Finding things](../plans/2026-12-27-finding-things.md) (decided on 2026-12-28): "Get it ready" fetches the server and EmbeddingGemma 2 once, while an engine already on this Mac stays under "More options". It never rents, starts or stops a computer.
    - **A model elsewhere is a full choice and no exception.** It chats, helps and joins the crew as one on this Mac does. Nonlinear holds nothing back because of where a model runs. It says plainly where that is: "Runs on gpu-box. What you write goes there.", and at one of the crew "What it reads of the project goes there." "Stays on this Mac" stands only at what runs here and is shut in: what Nonlinear starts itself gets no internet, a key of its own and no port, only a socket file that nobody but the owner can open. With LM Studio, or another program that may only pass things on, nobody can tell from outside, so the page asks where its models run, and says "May run on another computer of yours" if there is no answer.
    - **Only you add a computer,** in the window, with a last yes in the Mac's own small window. Over the internet by `https` or a tunnel. Without either, after one sentence. An agent or a file in a repository can never name an address. A key for it is in the Mac's Keychain.
    - Models that run in Ollama's cloud are left out at first, with "Show them" beside it. They count toward the owner's account at Ollama and cost by use, and the page says so first.
    - The page "Your own models", beside the AI accounts, has two sections, "On this Mac" and "On your other computers". It lists the models with their setup: the model file, the second model that makes it quicker, how much text it keeps in mind, text only or pictures too. A setup that the owner has already can be taken over. What a program can't do is said and not hidden.
    - *The memory* is asked about only for models on this Mac. One at a time there at first, a setting. Splash doesn't say how far it is while it loads, so the page says how long it took the last time. Before a big one starts, the page says how much of the Mac it takes and who is working right now, because builds and tests share that memory. Unused, it goes to sleep and gives the memory back. Each other computer has a line of its own.
    - *If a computer doesn't answer,* the page says so and the work waits. It never goes on by itself with an account or a key.
- *12b. Work in a project.* The same chats, now with files, commands, the hooks, `non`, and the strip with the agent's issues and pull requests. This is what stage 11 called 11c, all but the code beside the chat, moved here with everything that was said there ([the plan](../plans/2026-12-26-stage-12-chats.md), Tasks 10 to 16): the runner of 6a, which is built here first and which 6a then uses; every start of a program and every "Allow" in the pane that the app draws itself; the attack by a fresh agent; and a separate yes from the owner.
  - **Your own models have somebody who looks after them, at first,** wherever they run. *As one of the crew* such a model runs inside Codex, which supports that officially and needs the engine's Responses form, so the hooks and `non` are the same as for everybody else. Claude Code is a second choice, off at first, because Anthropic doesn't support it with other models. It needs the engine's Messages form, and is the only way for an engine that has no Responses. An engine with neither chats and helps. Either runs on this Mac and reaches the model, here or elsewhere, through a pass-through in Nonlinear's server, with a pass for this one run. "Runs on" lists your own models apart from the accounts, by computer. The owner picks who looks after it, an agent on an account. It takes only what that agent or the owner gives it, works in a worktree of its own without the internet unless the owner allows it, and what it finishes goes to "Needs a check", where that agent checks it. **The owner can set "It works alone"** *(2026-12-27: "Users need to be able to make their own choices and accept their own risks")*, and also let it lead, work in goals or check others' work, each off at first with one honest sentence. Numbers such as one model at a time are settings, too. Only the owner sets any of this, never an agent, a file or a text. Nonlinear holds these settings, not the model: a small model makes more mistakes, and one whose refusals were taken out doesn't stop at anything by itself, also not at an instruction that somebody hid in a file.
  - ***As a helper* it answers an agent that asks it.** An agent on an account hands it one small, closed task through `non` or `non mcp`, the same way for Claude, Codex and Gemini. The helper gets that text and the files that go along. Nonlinear gives it no files of its own, no commands and no internet. The agent that asked answers for what it does with the answer, and the issue shows which model had a part in it and where it ran. It never counts as proof or a check. Off for each agent until the owner turns it on, because a model takes much of the memory, and because what the agent sends along goes where the model runs. Several that ask at once wait in line and see it. Its tokens count apart, as "Your own models", by computer. On this Mac it costs nothing. What a rented computer costs, Nonlinear can't see. Where it costs by use, agents have a limit for a day, which the owner sets or takes away.
- *To try first:* talking with each program without its tools, and that each counts toward the plan; Dockview in the Mac's own web view, by keyboard and with a screen reader; on a quiet Mac, whether the hooks and `non run` work with one of your own models behind Codex, how much memory is left for builds beside a loaded model, and how well such a model uses `non` at all. If that last one is poor, the page says so where the model is chosen ("It did 4 of 10 small tasks"), and the owner decides whether it joins the crew.

**13. For everybody.** *(Asked for on 2026-12-27.)* [The plan](../plans/2026-12-27-stage-13-for-everybody.md) has three parts, at three times. *Easy first,* early: one table of all settings, the few that most people want in sight, the rest behind one line. *A download and updates,* after the first real use: signed and checked by Apple, for people who don't build it themselves. *The setup,* last: set up for you, from an example, or walked through, with the guided way for each connection.

**14. Add-ons.** *(Asked for on 2026-12-27: "totally an extra thing if we manage to get everything else built and working".)* [The plan](../plans/2026-12-29-stage-14-add-ons.md) is ready. People build their own pieces: a pack of colors, views and ways of working without any code; a piece of the window; something that works by itself; a new AI program or service. At first each runs in a fence, says before the press what it wants to do, and can be given more. The main way is to say what it should do, and an agent builds it. A public list shows what others made; it needs no server of the makers. The word is "add-on", because "plug-in" is what the AI programs call theirs. Nothing waits for it. What helps it is good anyway: named places in the window, names of events that stay, and the settings as one table.

**15. A Windows version.** *(Asked for on 2026-12-28: "we could also add a Windows version to our roadmap eventually".)* [The plan](../plans/2026-12-29-stage-15-windows.md). It comes after the Mac version is finished and in real use. What is known so far:

- **What helps.** Tauri, which makes the window, also runs on Windows. Our pages should need little there, but Windows shows them with the engine of Edge, so they are tested on it too. GitHub lends Windows computers for the tests of a public project for free. Getting the core onto Linux ("Where it runs", Task 13) separates much of what only a Mac has, so it comes first.
- **What has to be made anew for Windows:** where keys lie (the Mac's Keychain), notices, the menu bar, how programs are started and stopped, how two folders change places in one step, and the hooks of the AI programs there. By a rough count on 2026-12-28 about one file in five of our Rust code had something in it that only a Mac or its relatives know.
- **What costs money.** Nothing at first. Without a signature Windows warns before the first start, and with "Smart App Control" on it doesn't start such an app at all. A bought signature ends the second, but Windows can still warn at first. SignPath Foundation signs open projects for free. So the first version is for people who know that warning, until the owner decides otherwise.
- **What nobody can replace:** somebody who uses it for a while on a real Windows PC. You have one, and will try it there.
- **Until then:** new code takes the way that works on every system, where that costs nothing more. Nothing is built for Windows ahead of time.

**Watching agents.** *(Asked for on 2026-12-29: "use a browser from inside the app", "an optional sidebar display for subagents that are working for each agent instance as well as background tasks".)* [The plan](../plans/2026-12-29-watching-agents.md) stands beside the stages: one Browser beside a chat or the code, which an agent uses while the owner watches and can take over, and beside each chat and in Crew the helpers and commands that work for an agent right now. The lines in Crew come first, because they need only the hooks of today. Websites stay off until the Browser was attacked and the owner said yes once more. It is drawn in `docs/mockups/watch.py`.

**The guide.** *(Asked for on 2026-12-29: "a "how-to" guide or like mini wiki that explains all of the screens and features", "always accessible", "searchable". The drawings were approved the same day.)* [The plan](../plans/2026-12-29-the-guide.md) stands beside the stages. One set of short articles has three doors. *A quiet "?"* at the right end of every screen's top bar opens the guide beside the screen: what this screen is for, what you can do here, the keys that count, and a search through all articles. It is there only after a press and gone after the next, and it works while Nonlinear doesn't answer, because the articles are built into the page. *A book in Docs,* "How Nonlinear works", comes with stage 7. It can't be changed there, is in no backup, and can be hidden. *The search over everything,* which stays the magnifier and `⌘K`, shows the articles last. `non guide` and "Ask the guide" come with finding things and stage 12, so an agent answers from the guide and not from a guess.

- **What keeps it true.** The articles are Markdown files beside the code. Keys, settings, buttons, flags, screens and the commands of `non` are named by their IDs or looked for in the app itself, so a name that is gone stops the change, and so does a screen or a page without an article.
- **What no test sees.** A step that is no longer right turns nothing red. So whoever writes an article does every step by hand in the running app and notes the day and the version, a helper tries the articles again at the end of each stage, and a list says which to read again. An article can be wrong for a while.
- **What it leaves out at first:** pictures and the book, which come with Docs, "Ask", which comes with chats, and the same articles as a website, which is the owner's to decide.

## 2.14 Try these before relying on them

Each is a short throwaway test at the start of the stage that needs it. If it fails, use the fallback and tell the owner.

| Test | Stage | If it fails |
|---|---|---|
| Hooks and `non mcp` work in a Claude desktop session, with the right identity in each worktree | 1a | Use `non` alone |
| Many SQLite writers at once from `non` behave as 2.6 needs | 1a | Send every change through one queue in the server |
| The pinned iPhone app keeps its key and data for weeks | 2 | Pair again with one code |
| Notifications reach the pinned app from its online address | 2 | Badge and list when opened |
| The pinned app can scan a pairing picture with the camera and keep the key | 2 | Paste a long code sent from the Mac |
| A usage reset also counts for `claude -p`. Anthropic's page says that it does for Claude Code, and that the limits are shared across the account; only the button is in the Claude app, on the web and on the phone. Try it once with a real reset | 12b and 6 | Tell the owner before building the chat; offer Codex, or a session in the Claude app that reads messages through `non` |
| A full crew's normal day stays well under Cloudflare's free limits | 2 | Send bundles less often |
| The runner can start, follow, continue and stop a Claude, a Codex, a Google (Antigravity, `agy`, since June 2026) and a GLM program, and each counts toward the owner's plan and not a paid key | 1a for Claude and Codex; 6 for the rest | Leave out that program and offer briefs to paste |
| BlockNote pages convert to Markdown and back without losing anything | 7 | Limit the kinds of block |
| The package for sealing a file with words (`age`) opens and is opened by another program of the same format | 9e, Task 10c | "Send a copy" comes without a lock, and says so |

## 2.15 Checked, and not checked

**Checked in official documentation or files on 2026-12-24:** the licenses in 2.3; SQLite's single writer and live copies; Tauri's background running, menu bar icon and start at login; GitHub's hourly limit and unchanged-request rule; Linear's paging, its archived flag and its one-assignee limit; Claude Code hooks working in the desktop app; hook replies that add text for Claude before a tool runs, when a prompt is sent and when Claude stops; that `claude -p` signed in with a plan draws from the plan's own limits (help article updated 7 October 2026); Cloudflare's free limits for Workers, D1 and Durable Objects; Tailscale's free plan and its non-commercial limit; that GitHub's standard machines are free for public repositories.

**Read only through a summary of the page, so confirm before relying on them:** environment variables in `.mcp.json`; Codex support for MCP servers over HTTP; GitHub's `reviewThreads` and `isResolved` fields; Codex hooks, their file and their fields; that `codex exec` uses the saved sign-in.

**Found since, in official pages, on 2026-12-25:** Linear gives at most 250 records at once, allows 2,500 requests an hour, and takes a personal key for its files. Its terms (2.2 g) forbid using its service to build something that competes with it. The owner decided on 2026-12-26 to go on; the plan for 1c has the reasons and the other way. `claude -p` always uses `ANTHROPIC_API_KEY` if it is set, and a switch that ignores the plan's sign-in (`--bare`) is announced to become its default, so stage 6 has to look at that first. Until then nothing can be spent by it unnoticed: `non run` takes paid keys out of the environment, so such a run would fail and not cost anything, and every real run looks at the first line's `apiKeySource`, which has to be `none`. Personal Google accounts moved from the Gemini program to Antigravity (`agy`) in June 2026, and Google allows other programs to start it.

**Not found or not checked:**

- Whether `gh` passes through the headers needed for conditional requests.
- iPhone support for background sending.
- Whether `claude -p` can spend paid usage credits after the plan's limit, if the owner has them turned on. The app must assume it can.
- What most of Linear's documented features do in detail. They were listed from page titles.
- Whether Gemini's command-line program supports MCP. `non` works regardless.
- Which Rust libraries to use for SQLite, web push and the Keychain, and which code editor to use in stage 7. Any choice needs a license that fits an MIT project.
- Whether Cloudflare's free plan asks for a card, and which plan each of the owner's accounts is on.
- ~~What it takes to give strangers a ready-to-open Mac download.~~ Found on 2026-12-27: a certificate that comes with Apple's paid membership, which the owner has, and Apple's check. The plan of stage 13 has it. Until then, the app is built on the owner's Mac.
- A trademark check on the name.

## 2.16 Left to the builder

Table columns and indexes, API paths, folder layout, state handling in the web interface, how live updates travel, library choices not named above, error wording that follows 2.1, test tools, and how often background jobs run, within the limits given.

**Testing.** The rules in 2.6 and 2.7 need tests that run against a real database file, with a clock the test controls. Tests that use stand-ins must say so. Every pull request states what was tested, what was only written, and what could still break.

## 2.17 Before the first line of code

1. The owner approves this document. *(Done, 2026-12-24.)*
2. A build plan for 1a is written and approved.
3. The owner says yes to creating the public repository. It starts with this design, the mockups, an MIT license, a short README, rules for contributors and agents, and automated checks. Search every file for private names and keys before the first push.
