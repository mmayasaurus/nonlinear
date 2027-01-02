# Stage 13: for everybody. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Somebody who has never seen Nonlinear can download it, open it, set it up in a way that fits them, and find every setting again. Nobody is overwhelmed on the way.

**Architecture:** One table in the code knows every setting: its name, its sentence, whether it is in sight, how it is at first and why, and who may set it. The pages of settings, the search, the setup, the examples and the help read that table. The setup is a page like any other, and it uses the same parts as the settings. The download is built by GitHub's machines and signed on the owner's Mac. Updates come through Tauri's own updater, and only from Rust.

**Tech Stack:** That of 1b. New, in part two only: `tauri-plugin-updater`. Apple's `codesign`, `notarytool` and `stapler`, which come with Xcode's tools, on the owner's Mac.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 1.8, 2.1, 2.9 to 2.11 and 2.13, and what the owner asked for on 2026-12-27. It builds on [1b](2026-12-26-stage-1b-the-window.md) (Tasks 14, 16 and 17), and on the plans of the stages whose settings it shows. The plans [who does what](2026-12-27-who-does-what-and-ways-of-working.md) and ways of working are written at the same time, on another branch. They count on Task 1 here.

**In plain words, for the owner:** this plan has three parts.

1. **Easy first. This one comes now.** On every page of settings you see only the few things that most people want to set. The rest waits behind one line, "More options". You never need it. If you want to know what a word means, there is a little "i" beside it. Nothing is explained unasked.
2. **A copy for another Mac.** Your app gets a signature from Apple's system, so that another Mac opens it without a warning. There is one file to download, and a button for new versions. This part can come as soon as you want to give Nonlinear to somebody.
3. **The setup. This one comes last,** because it shows what is there by then. It asks how you want to begin. You can have it set up for you, start from an example, or be walked through. You can change everything while you go, and you can skip all of it. **"The basics" takes a few minutes:** your name, one AI account or none, what your agents may do, and one job from start to finish. Everything else waits under "Later": your phone, other people, where your work is saved, bringing your old things along, tools, models on this Mac, and more. Whatever has to be connected is guided step by step. You can try things on made-up issues: stop an agent, undo, get something back. Afterwards the page **"How am I set up?"** shows what works, what is half done and what isn't there, each with one button. If you have Nonlinear on another Mac, you can bring its setup over, or connect to it.

**Nothing in here is a rule for you.** Where I think that something is unwise, it is a setting that begins careful and says why, and one press changes it. What really can't be done is said as a fact, with its reason.

# The short design

## What you get

**Easy first**

- At the top of each section, at most five ordinary settings, each with a first setting that works.
- Under them one line: **"More options (8)"**. Open it once, and it stays open in that section.
- If you changed something in there, the line says "2 changed". What costs money or gives a right away is never in there, on or off: it always stands in sight. What is wrong right now is never behind that line either.
- If you would rather see everything at once, one switch does that for all pages. There is no "expert mode": everybody has the same settings. `⌘K` finds every setting by its name. If it is folded, the page opens it.

**A copy for another Mac**

- A page on GitHub with one file. You open it and drag Nonlinear into the Applications folder.
- Your Mac asks once whether you want to open something from the internet, and says that Apple looked at it for harmful software.
- When there is a new version, Nonlinear says so, makes a backup, and puts it in when you say so, or by itself if you want that.
- Help in plain words, a way to report trouble, and a page that says what Nonlinear has put on your Mac and takes it back.

**The setup.** Its first page asks one thing: **How do you want to begin?**

| | What happens |
|---|---|
| **Set it up for me** | You add your accounts, or none. You write in your own words how you like to work. One page then shows everything it would set, and why. At first nothing is set before you press "Use these". You can also let it set things at once and show you afterwards |
| **Start from an example** | Six ready setups, each with one sentence for whom it is |
| **Walk me through it** | It shows what Nonlinear does, chapter by chapter, with the real settings beside it. You say how much of it you want |
| *I have Nonlinear on another Mac already* | Bring the setup over, or connect this Mac to the one with your board |
| *Skip this and start* | Everything has a setting that works |

Choose for me comes last in the first walk, after AI accounts, GitHub, the team and first project. It offers a setup without AI and opens again from Settings > General > Setup (Task 13b). You can skip it.

You can mix them. You can go through an example page by page, and also through what was set up for you.

**It works when:**

1. Every setting that can be saved is in the table. A setting that somebody adds without it can't be saved, and a test says so.
2. Each section shows up to five ordinary settings first. Rights, spending, possible loss, weaker protections and current problems stay in sight as well. Every first setting says why it is like that, and the owner can change every one of them.
3. A Mac that has never seen Nonlinear opens the downloaded app with one question and no warning. It also does so without the internet.
4. An update from the version before keeps every issue, every setting, the command `non` and what the Mac had allowed. Stopped at any moment, there is one whole app, the old one or the new one.
5. "Set it up for me" adds no key, turns on nothing that costs money, changes no limit of it, makes no choice that puts an account at risk with its company, and gives no right away, without a press of the owner's for that one thing, whatever the text says and whatever the model answers.
6. The setup can be done from start to end with the keyboard alone, with VoiceOver, without the internet and without any account. What has to be connected says then what is missing, and can wait.
7. Somebody who has never seen it gets from the download to their first issue while nobody helps them.
8. Everything that can be connected has its walk in a chapter. Something that is added later without one doesn't get through the tests.
9. "How am I set up?" says the truth: a connection that was cut a minute ago says so at the next look, and never "Works".

## The words

**First setting:** how something is before anybody touched it. **In sight** and **folded:** on the page, or behind "More options". **Chapter:** one part of the setup. **Walk:** the guided way to connect one thing, made in [stage 2](2026-12-26-stage-2-the-phone.md), Task 10b. **Example:** a ready setup, saved as a file. **Practice:** the board of 1c in a window and a database of its own, to try things on. It is filled with a copy from Linear or, by Task 11, with made-up issues.

## Easy first: how it is counted

This is for whoever builds a page: how it is when somebody opens it for the first time. It holds nobody back. "Settings pages: short, with the rest behind one line / everything in sight" is a setting itself, for all pages.

- **One row is one value that is saved.** Each Mac notice has its own row, also if they stand under one heading. Who has to look, for each type of work, is one row, because a team keeps it as one value. Two values that make no sense alone, such as "from" and "to", are one row that keeps two fields.
- **A list of what the owner made counts as one:** accounts, statuses, labels, repositories, ways of working. A list is never folded. What can be set for each of its entries has a page or a window of its own, and the same rule holds there.
- **Buttons that do something** ("Back up now", "Put this team in the trash…") aren't settings and aren't counted.
- **Fewer than two folded settings make no line.** Then they stand in sight. Two exceptions keep their place under More options even alone, the working command `non` and the last extra choice in a notification group.
- **What costs money, gives a right or can lose something stays in sight,** also while it is off, and besides the five. Keep a changed choice that weakens a protection in sight too.
- **A company's rule shows only where an account is at risk,** by the company's own words or because they aren't clear. It comes when somebody picks the choice that brings the risk: one sentence right under it, such as "Kimi can suspend an account for this", with "Read it at Kimi". Nobody who stays with the first choice ever sees it. Afterwards it is behind the "i" at that choice, on the account's page. Everything else that a company says isn't shown as a rule anywhere. *(The owner, 2026-12-27: "otherwise there's no reason to show every rule for everything all the time".)* For that there is one part for all companies, `company-says.tsx` of the plan for more AI programs.
- **"Wrong right now" is for the page to say,** not for the table. An example is the command `non`: its place is folded while it works. When it doesn't, the line comes up by itself and says what to do.
- **What only changes how one screen shows things** (grouping, sorting, columns) stays in that screen's own menu, as Apple advises. It isn't a setting here.

### The approved pages of 1b, held against this

Use the tables in [One page, several plans](2026-12-28-one-page-several-plans.md#1-settings)
for what is in sight and what folds. Task 1 brings the rows and the little "i".
Task 1b moves them together. Your name stays in General when Your profile arrives.
On an agent’s form keep Name, Face and Account in sight, with Strengths and Teams
under More options unless they give access. A later stage brings its own rows
with the drawing of the section they join.

## The little "i"

*(Asked for on 2026-12-27: "each option in the settings has a little "i" in a circle next to it that can be hovered over", and a few minutes later: "in places where its already written, we don't need the little i, just anywhere that it might help a user understand something better".)*

- **Where a sentence stands beside or under a setting already, there is no "i".** The sentence stays where it is.
- The text comes when the mouse rests on it, when the keyboard is at it, and on a press, because a phone has no mouse. `Esc` or leaving closes it. VoiceOver reads it as the description of the setting.
- One to three plain sentences, at most 240 characters: what it does, what it is good for, and why it is like that at first. A price and what can go wrong never stand in there only: those are in sight beside the choice. A company's rule goes in there once its choice was made, and was in sight when it was.
- It may also stand elsewhere in the app, beside a word or a number that somebody could wonder about. Those texts are in one file too.
- **Words such as "issue", "pull request" or "repository"** have it as well, in the setup and everywhere else: one short sentence, at the first place on a page and only there. *(The owner on 2026-12-27: "lets add them as little hover-over "i"s instead of showing them by default so we're not treating users as amateurs lol".)* So the pages of the setup are short, and what somebody might want to know more about is behind the "i".

It is drawn on the branch for "who does what" (`PreferencesInfo`), and the owner liked it. It belongs to this plan and not to that one: the text of the "i" is a column of the table, and the same test holds both.

## How others do a first start

Read on 2026-12-27. The addresses are at the end.

| Who | What they do | What we take | What we don't |
|---|---|---|---|
| **Apple's guidelines, Onboarding** | "Fast, fun, and optional." Teach by doing. Tips near the thing they are about. "Postpone nonessential setup flows." If people skip it, don't show it again, but keep it easy to find | All of it. "Skip this and start" is on the first page. "Practice" is for doing. The little "i" is the tip near the thing | Nothing left out. But we do offer a long way too, for whoever wants it, because it was asked for |
| **Apple's guidelines, Settings** | First settings that suit most people, few settings, and no question that the app could answer itself | We look for the programs, the region and light or dark, and don't ask | "Minimize the number of settings": we have many, so we fold |
| **Things** | A project "Meet Things" in the real list at the first start. "Create Tutorial Project" in the Help menu brings it back | "Practice" with made-up issues, and a way to get it back | It isn't one's own work, so it can't be taken for it: a window of its own with its bar, away with one press |
| **Linear** | Its start page suggests a demo workspace before one makes one's own. A new workspace gets one team by itself | Something to look at before one's own work is there | Different guides for each role. Ours is one person |
| **VS Code, walkthroughs** | A checklist. Each step has a picture and something to do. "Don't add an excessive number of steps." It can be opened again from the menu | One picture and one thing to do for each page. The chapters as a list at the left, with marks | Several walkthroughs beside each other |
| **VS Code, settings** | "Commonly Used" on top. A bar beside what was changed. Advanced settings stay out of the search unless one asks for them | Few on top, and what was changed is said | **The opposite for the search:** ours finds folded settings too, or nobody would know that they are there |

## Say it, and let people choose

*(The owner on 2026-12-27: "Users need to be able to make their own choices and accept their own risks.")* For each limit the question is who is stopped. If it is the owner, it is a setting, or it is a fact. If it is an agent, a file or a text from outside, it stays, and the owner can give that right away.

**What was a limit in this plan, and is a setting now:**

| What | At first, and why | The other choices | What can happen, said beside it |
|---|---|---|---|
| How much a page of settings shows | Keep them short, up to five ordinary rows per section | Everything in sight | |
| Whether "Set it up for me" asks | It shows everything first, because it can misread a sentence | It sets things at once and shows them afterwards | "Something may be set that you didn’t mean. One press takes all of it back." |
| What it may set | What can't do harm | Everything but the four things below | "It could start Nonlinear at login, or read files of other programs." |
| What agents may set, for all, a project or one agent | Nothing. They tell you | They offer it as a button · they set it and tell you | "An agent that reads a stranger’s text could change a setting because of it." |
| Words in somebody else's setup file | You tick each one, because agents follow them as yours | All are ticked beforehand | "A sentence in there can lead your agents." |
| What goes along in your own setup file | Settings only | Also names, folders, repositories, commands, your own texts, each with a tick | "Whoever gets the file can read it." |
| Looking for new versions | Never. GitHub sees the internet address of your Mac each time | Each day, or every so many hours | "GitHub sees your Mac’s internet address." |
| Putting a new version in | You press, because agents may be at work | When I quit · when nobody is at work | "Something may look different when you come back." |
| Where new versions come from | The page of this project | Any other address, with its key: a copy of your own, say | "Whoever has that key decides what runs on this Mac." |
| Going back to an older version | Never by itself, because the work since then isn't in the older one's backup | You pick one from the list | "What happened since the update isn’t in it." |
| An update without a backup | A backup comes first | Go on without one, if it can't be made | "If the update goes wrong, there is no way back." |
| Where the app stands | Advice: the Applications folder | "Run it from here" | "The command non and the start at login end when you move it." |
| Macs with an Intel chip | Offered, with "Not tried yet. It may not work" | | |
| "Agents may work in it, too", in Practice (1c's switch, the same for both fillings) | No, so nobody works on made-up things | Yes | "That uses your AI plans for made-up work." |
| Who gets a report, and what is in it | You copy it for this project's page. Fixed fields only | Another address · also titles, error texts, the last lines of the log, each with a tick | "Everybody can read what stands on that page." |
| How often "How am I set up?" looks by itself | Each day, and when you open it | Each hour · each week · a time of your own · only when I press | |
| Which chapters the setup shows | Those that fit what you ticked | All of them, with one press | |
| What goes to another Mac of yours | Everything but keys, because it is yours | Leave out what you like | "Whoever gets the file can read it." |
| What another Mac may do that is connected to your board | What a phone may, because it can be lost like one | Everything that you can do here | "Whoever has that Mac unlocked can then empty the trash and add accounts here." |
| What stays when you take Nonlinear off | Issues, files, backups, account folders | Each with a tick, into the Mac's trash | "It is gone when you empty the Mac’s trash." |

**Four things always take one press of the owner's each,** whatever else was given away: adding a key or an account; turning on something that costs money, or changing a limit of it; a choice that puts an account at risk with its company; and giving one of these rights away. Money and an account are the owner's own risk, so nobody else takes it. And an agent that has one right could otherwise give itself all the others.

**What stays without a choice, and why:**

- The Mac runs an app that nobody has moved yet from a folder that is gone afterwards. A link into it leads nowhere.
- Tauri's updater doesn't put in a file without a signature. Its page says "This cannot be disabled." Which key it takes is a setting.
- An older version can't read a database that a newer one has changed. So going back means the backup from before.
- Apple writes the name of the membership into the app.
- There is no computer of ours that could take a report by itself. That is why none is sent.
- The app needs macOS 14, because the way in which a hidden window stays awake isn't there before (`docs/notes/window-trial.md`). Windows and Linux: the Dock, the notices, the Keychain and the window are made for the Mac. A Windows version is stage 15, after this one.
- The words of a key are in no file that Nonlinear writes. The Keychain holds them, and Nonlinear never shows one again. A setup file has an empty place with the company's name there.

## The attacks first

| Way | Who could do what | What stops it | What stays possible |
|---|---|---|---|
| **The text "How do you like to work?"** | Somebody pastes a text from the internet with orders in it | The model has no tools (12a). Its answer is a list of names and values and nothing else. Code holds each one against the table. At first nothing is set before "Use these" | A strange proposal. It stands on the page, before the press or after it, and one press takes it back |
| **The model's answer** | It proposes to turn on a key, the cloud, or merging by itself | The table says who may set what. Keys, money, choices that put an account at risk, and rights go to "Only you can turn these on", whatever the answer says and whatever the owner gave the setup. The function that sets things refuses them once more | What the owner let the setup set, it can set wrongly |
| **An example from somebody else** | The file carries rules that reach all agents | What it has in words (rules) is shown in full, each with its own tick, and nothing is ticked at first. A command is shown whole and confirmed in the pane that the app draws. A key can't be in it | The owner ticks a bad sentence. It reaches agents as the owner's own, can be read afterwards, and can be undone |
| **An example that is broken or huge** | Holds up the window | One form with a version number. Above 500 KB it says how big it is before it reads it, and reading can be stopped. What isn't known is named, and nothing is read by halves | Nothing known |
| **The download** | Somebody changes the file on its way or on the page | Apple's signature and check, a list of checksums, and, once the owner has switched on "immutable releases" (Task 4, Step 1), a release that can't be changed afterwards. Without that, whoever gets into the owner's GitHub account can swap the file and the list beside it, and Apple's signature and the key of the updates are what is left: they don't come from GitHub. GitHub's note of the commit covers only the unsigned build, and the owner's Mac checks it before it signs | A program on the owner's Mac that swaps the app while it is signed. Whoever has the owner's GitHub account *and* the certificate |
| **The update** | Somebody puts a bad version where Nonlinear looks | It needs a signature with a second key, which only the owner has. Tauri checks it, and that can't be turned off. The version is signed along, so an old one can't come back as a new one. Another address needs its own key and a press of the owner's | Whoever has that key and the GitHub account. Whoever has the other address, if the owner chose one |
| **The update** | A page in the window starts one | No page can call the app. The page asks the server, the server asks the app, and the app goes by what the owner chose | Nothing known |
| **The report** | A name, a title or a path goes to a public page | At first the report has fixed fields, and none of them is free text. Whatever else goes along has a tick of its own. The owner reads all of it before it is copied, and nothing is sent by itself | What the owner ticks, or types beside it |
| **Another Mac** | Somebody pretends to be the owner's second Mac | It is paired like a phone: a text that counts once, the same six digits on both, and a press on the Mac with the board. At first it can do what a phone can, and it is cancelled like one | Whoever has the unlocked second Mac is the owner, as far as the owner let it |
| **Practice** | A made-up agent's question lets something real run | What "Agent one" does is a list in our code. Its command is a text that nothing ever starts, whichever button is pressed | Nothing known |
| **The signature** | The legal name behind it lands in the repository or a log | This project is signed on the owner's Mac and not on GitHub. The script keeps what the tools say to itself. A test puts a marker word where the name would be | **It is in the app itself.** Whoever has the file can read it. See the first question |

## Choices

**Who builds, who signs**

| Way | For | Against | |
|---|---|---|---|
| GitHub builds and signs | One press | The certificate and its password lie at GitHub. Tauri prints the name on the certificate into the log, and the log of a public repository is public | No |
| The owner's Mac builds and signs | No key leaves the Mac | Nobody else can check what was built | No |
| **GitHub builds, the owner's Mac signs** *(my pick)* | The unsigned build is in the open, with GitHub's note of the commit. The certificate stays in the owner's Keychain | Two steps in place of one. Signing changes the file, so nobody else can hold the published one against that note. From there on, one trusts the owner's Mac | **Yes** |

**How the setup keeps its place.** It is one entry in `prefs`: which way, how much, which page, what was left for later, which settings it has shown. No table is needed for that. After an update it compares the settings it has shown with the table, so it can offer only what is new.

**Where one practices.** In the one "Practice" of 1c: a window and a database of its own, with its bar. The setup fills it with made-up issues and opens it at the chapters that have something to try. The real board has no practice team, so nothing there has to leave one out: no number, no search, no agent. What a chapter *sets* is set in the setup and goes for the real board; what it lets one *try* happens in "Practice".

**Who plays the agent in there.** A real one would use somebody's plan and take its time, and there may be none yet. So "Agent one" is played by our code: it takes the issue, asks its question, waits for the answer, and hands in what it made. It says "Made up" all the time. With "Do the same with yours" a real agent does a real job.

**Going back to a backup, to try.** "Practice" has a database of its own, so there one goes back for real, by the same code. The real board isn't touched, and no other small copy is needed for it.

**Which Macs.** Two files: one for Apple chips, one for Intel, both for macOS 14 or newer. Nobody here has a Mac with an Intel chip, so that one says "Not tried yet. It may not work." GitHub has free machines that build it. Models of one's own need an Apple chip, because Splash does.

**Languages.** English only. The names and sentences of all settings are in one place from Task 1 on, and so are the texts of the "i". The words of the screens stay in the screens. Moving them into one file now would touch every screen while others build them. Days, weeks and numbers follow the Mac's region already.

## What it won't do

- **Send anything about you to us.** There is no "us": no server, no counting of users, no reports by themselves.
- **Go into the App Store.** This way needs no review by Apple, only its automatic check for harmful software.
- **Hold you to a rule of ours.** See "Say it, and let people choose".
- **Know a password.** Each account is signed in by its company's own program, as in 1b, and an agent signs in for the owner only where that account's own setting allows it (the plans for tools and for API keys have it).
- **Share anything between two people.** That has a plan of its own. A setup can be handed over as a file.
- **Bring work over.** The setup links to it: Linear (1c), GitHub issues and tables (9e), and saving everything as files (9e).

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **Whose name may stand in the signature?** Apple writes the name of the membership into every app that it signs. For one person that is their legal name, and whoever downloads the app can read it. A company or a club can have a membership in its own name, but it has to exist in law. **This has to be decided before the first download, because a later change makes Macs treat it as another app** | Look up which kind yours is (Task 2 says where). If it is your own name and you don't want strangers to read it: give the signed app only to people who know you, and put nothing on the public page | Nothing is put on a public page |
| 2. **When does the signature come?** Your Mac ties what you allowed (notices, keys in the Keychain) to who signed the app. When that changes, it may ask again, or lose it | Soon: after you have begun to use Nonlinear and before stage 2, which is the first to put keys into the Keychain | With the rest of this stage, and your Mac may ask some things again |
| 3. **How is "Look for new versions" at first?** Everybody can change it. GitHub then sees the internet address of your Mac, as with every page you open there. Nothing about you or your work goes along | Off, and the setup asks once. "Look now" is always there | Off |
| 4. **Does the name "Nonlinear" stay?** Two companies already sell AI software under it, and it stands close to "Linear". A look around found nothing that forbids a free project, but no lawyer has looked | Keep it while only people you know use it. Before it is shown to many people, let somebody who knows the law look | It stays, and nothing is promoted |

# The build plan

## Global Constraints

Those of 1b, and:

- **One table, one way in.** A setting is saved only if it has a row. Its name, its sentence and its first setting are written nowhere else.
- **A row's `id` never changes,** because saved examples use it. When a setting goes, its row stays as "gone", with what took its place.
- **A first setting never changes silently.** Whoever never touched a setting would get another one without a word. A new version that changes one says so in "What is new" (Settings > General > Setup > New versions), with the setting itself, and a test compares with the table of the last release.
- **No limit of ours without a setting.** A row's form has no highest number but a fact, and says which. Where a first setting is careful, the row says why and what can happen, both on the page, and the owner can take every other choice with one press and no second question.
- **A company's rule is never enforced,** and shown only where an account is at risk. The words come from `SAYS` in `crates/wire/src/company_says.rs`. No page here has a sentence of its own about one.
- **Who may set it is checked in the core,** not on a page. The setup, an example, a model and an agent all go through the same function.
- **At first nothing is set before a press.** One press takes a whole setup back, however it was set. `⌘Z` takes back a single setting.
- **No name in what a release leaves behind.** Certificate names, team numbers, addresses and account names are in no script, log, note, issue or pull request. Tests use the marker word `SIGNER-MARK`.
- **This project's releases are signed on the owner's Mac,** and no secret of Apple's lies at GitHub. That is my pick for the owner, not a lock: whoever builds a copy of their own can sign with their own certificate, here or on GitHub. `signing.md` says what stands in a public log then.
- **Nobody needs a certificate to build it.** The build from source stays free, unsigned, and without an account. `scripts/build-app.sh` keeps taking Apple's variables out of its environment, unless it is called with `--sign`.
- **The page speaks to nobody.** Looking for a version is done by the app in Rust, only at the address that is set, and where that one forwards to. At first that is this project's page on `github.com`.
- **Every sentence** is plain English. Words that never stand on a page: onboarding, wizard, preset, advanced, expert, beginner, simply, config, deploy, release channel. “Default” means only an inherited choice, with its value and source. Nobody is told that something is easy, and no word is explained unless somebody asks.
- **What gets connected has one guided way,** the walk of stage 2. No chapter and no page of settings has steps of its own.
- **No sample names** in examples and in the made-up issues of "Practice". `AGENTS.md` allows no name of an agent or a project in what the program brings along. So the made-up agents are only called "Agent one" and "Agent two", and the project is called by what it is, "Practice". `AGENTS.md` gets a sentence that allows these three words, or Task 11 finds others.
- **New package:** `tauri-plugin-updater`, pinned when Task 5 begins, with its license looked up then. None for the page.

## Review Focus

1. **A setting is added in a later stage without a row,** or something that costs money is on and folded, or a limit of ours comes back as a fixed number. Pinned in Task 1.
2. **A model, an agent or a file sets what the owner didn't give away,** or gives itself more. Pinned in Tasks 9, 10 and 13.
3. **The update is cut off,** the disk is full, or the app isn't where it can be replaced. Agents are at work meanwhile. Pinned in Task 5.
4. **The downloaded app is started from the disk image or from Downloads.** The Mac runs it from a place that is gone afterwards, and `non`, the login item and the update would point there. Pinned in Task 3.
5. **Somebody quits in the middle of the setup, changes a setting elsewhere, and comes back.** The setup shows what is true now and writes over nothing. Pinned in Tasks 9 and 12.
6. **Something that is connected later has no walk or no chapter,** or "How am I set up?" says "Works" for what doesn't. Pinned in Tasks 12 and 12b.

## File Structure

```
crates/wire/src/          settings.rs (the table)  setup.rs (chapters)  leaves.rs (what goes where)  mac_asks.rs                 web/src/wire/settings.ts is made from it
crates/core/src/          set.rs (the one way to save a setting)  setup.rs  setup_file.rs  examples.rs  made_up.rs  known_wishes.rs
crates/core/examples/     six files, one for each example
crates/core/src/migrations/   NNNN_setup.sql
crates/server/src/        set_up_for_me.rs  report.rs  how_set_up.rs
crates/app/src/           update.rs  place.rs (is the app where it can stay?)  leave.rs (what it put on this Mac)
web/src/parts/            more-options.tsx  about.tsx (the little "i")
web/src/words/            about.ts (texts of an "i" that isn't at a setting), elsewhere.ts (what other apps call our things)
web/src/screens/setup/    First.tsx Chapter.tsx ForMe.tsx ChooseForMe.tsx Examples.tsx End.tsx, one folder with a small picture for each page
web/src/screens/preferences/  version.tsx  leave.tsx  report.tsx  how-set-up.tsx
scripts/release/          sign.sh  latest.sh  test-release.sh
.github/                  workflows/release.yml  ISSUE_TEMPLATE/{trouble,wish,config}.yml
SECURITY.md  docs/guide/get-started.md  what-goes-where.md  updates-and-leaving.md  signing.md
docs/notes/               signing-trial.md  stage-13-results.md
```

## What can run side by side

```
now, with 1b:       1 the table, easy first, the "i"      after 1b's screens (9 to 18b), before 1b's 19 and 20
                    1b one list, after 1 and the incoming Permissions, Chats and Reviewers
                    ─── from here on every task that makes a setting brings its row ───

part two:           2 certificate and trial ─┬─ 4 build and sign ─ 5 updates ─┐
(any time after     3 a Mac with nothing ────┘                                ├─ 8 a real other Mac
1b's 20)            6 words and leaving ─ 7 reports ──────────────────────────┘

part three:         9 core: the setup ─┬─ 10 examples and files ─┐
(after all other                       ├─ 11 made-up issues ─────┼─ 14 for everybody ─ 15 people ─ 16 the yes
stages)             8b draw ───────────┴─ 12 the pages ─┬─ 13 for me ─ 13b ────┤
                                                            ├─ 12b how am I set up ┤
                                                            └─ 12c another Mac ────┘
```

Task 1 is one builder for a few days, and nobody else touches `parts/`, `prefs.rs` or the pages of settings meanwhile. In part two, one builder has the app (3, 5) and one has the scripts and texts (4, 6, 7). Part three has one builder for the core (9, 10, 11) and one for the pages (12 to 13b). Choose for me also needs the examples from Task 10.

---

# Part one: now, with 1b

### Task 1: One table for all settings, easy first, and the little "i"

*(The guide, 2026-12-29: this task goes first, and [the guide](2026-12-29-the-guide.md) waits for it. Its articles name a setting by its `id` and take its name, its sentence and its page from this table, and a word from `web/src/words/about.ts`. So an `id` and a word stay for ever. `GONE` says what an old `id` is called now. In `about.ts` a word that is called something else now keeps the old one in `was: string[]`, and `no_word_disappears` compares with the list of the last version, as the test for `GONE` does. The guide's Task 2 adds a mark to that list, "used in the guide only", and such a word needs no "i" on a page. The "i" keeps its one sentence. How to do something is the article's.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 20 adds "What does this mean here?" for any marked words, and its Task 28 the switch "Only issues, no AI" and the line at the old place of whatever moved, which it reads from `GONE` here.*

**Waits for:** 1b's Tasks 9 to 18b, because it changes pages that are being built. **Has to be in before** 1b's Task 20: from then on names of settings are in a real database.

**Files:** Create: `crates/wire/src/settings.rs`, `crates/core/src/set.rs`, `web/src/parts/{more-options,about}.tsx`, `web/src/words/{about,elsewhere}.ts`, `NNNN_mac_sets.sql`. Modify: `web/src/screens/shell/settings-find.ts`, `crates/core/src/{prefs,edit,edit_rules,emptying,undo_rules}.rs`, `web/src/screens/preferences/{general,telling,look}.tsx`, the settings of a project, an agent's form, the command menu, `web/src/gallery/any-parts.tsx`, `AGENTS.md`. Test: `crates/core/tests/settings.rs`, `web/tests/settings.spec.ts`

**Interfaces, produces:**

```rust
pub struct SettingRow {
  pub id: &'static str,             // "notices.stuck". For ever
  pub name: &'static str,
  pub about: About,                 // the sentence, and where it stands
  pub of: &'static [OfKind],        // whose it can be, from the widest to the nearest: &[All], &[Team], &[All, Project, Crew]
  pub chapter: Chapter, pub page: SettingsPage,
  pub shown: Shown,                 // InSight | Folded
  pub depth: Depth,                 // Basics | Useful | Everything: from how much on the setup shows it
  pub form: Form,                   // YesNo | OneOf(&[Choice]) | ForEach { of, choices } | Number { least, most: Most } | Text { most: Most } | Day | Time { ready: &[Ms], never: &'static str } | Folder | List
  pub first: First,                 // Value(..) | AsTheMac | None
  pub why_first: WhyFirst,          // why it is like that at first. No row without one
  pub who: Who,                     // SetupToo | Owner(Why)
  pub freer: Freer,                 // Never | Always | If(fn(&Value, &Value) -> bool): which changes only the pane may write (12b, stage 6, 6c). Stricter counts at once, from anywhere the owner can press
  pub belongs: Belongs,             // Board | Person: from the first day. Person: Your profile in General, notices and "Notices at night", look and font, favorites, what is kept open. With 9f these go along with the person, and a second one on the board has their own
  pub goes: Goes,                   // InAFile | IfTicked | Never(Fact)
  pub kept: Kept,                   // Pref | Fields(&[Field]) | Owner(OwnerSet) | Mac(MacSet)
  pub words: &'static [&'static str],  // what people type when they look for it
}
pub enum About { Beside(&'static str), Behind(&'static str) }          // a sentence on the page, or behind the "i". Never both, never neither
pub enum WhyFirst { Suits(&'static str),                               // "Most people work in the evening, too"
  Careful { why: &'static str, can_happen: &'static str },             // can_happen always stands beside the choice
  AccountAtRisk(SaysId) }                                              // the other choice has a risk by its entry in SAYS. It shows when that one is picked
pub enum Most { NoneOfOurs, Fact { most: u64, why: &'static str } }    // "The Mac lets a program open 256 files"
pub enum Why { KeyOrSignIn, CostsMoney, AccountAtRisk, GivesRights,     // one press of the owner's each, always. CostsMoney: also a limit of it. GivesRights: also merging and ways in
  AtLogin, Personal }                                                  // the owner can let the setup or an agent set these, too. Personal: names, folders, reading other programs' files
pub enum Connection { AiAccount(AiProgram), GitHub, Phone, OnlineCopy }     // everything that can be connected, by kind. Here because Task 6 names it, long before stage 2 has its walks (`walk_of`, Task 10b there)
// Whoever makes a new kind adds it here, with its walk, in one pull request ("Where it runs", "The walks", says what goes along). Which ones the plans name so far, so that no two make the same:
//   1c, 3, 9e: Tracker(TrackerKind)    3: Repository    7: Folder    9e: Program, Webhook, Service(ServiceKind), Browser, Editor(EditorKind), OutsideDoor    9f: People, TakesPart    10: CloudAgent
//   12: ModelsHere(EngineKind), Computer, OldTalks(BroughtFrom)    tools: Tool    Where it runs: Carrier(CarrierKind) in place of OnlineCopy, PhoneApp    Where work is saved: BackupPlace, Place(SavePlaceKind), DatabaseCopy
//   More AI programs: ChatGpt, PlanKey(Company)    API keys: Key(CompanyId), CompanysCloud(Company)    OpenRouter: OtherService(i64), OtherProgram(i64)
pub enum Chapter { You, AiAccounts, Agents, MayDo, FirstJob, IfWrong, Projects, OldThings, HowWork, Tools, ModelsHere, Tells, MacAsks,
  Phone, People, Saved, Backups, Leaves, Money, WhereThings, Finding }          // all of the setup's, from now on: the walks of stage 2 name them long before the setup is built
pub const SETTINGS: &[SettingRow];
pub const GONE: &[Gone];              // Gone { id, now: Option<&str>, since: &str /* the version */, was_on: SettingsPage }: a setting that is called otherwise, stands elsewhere or is gone. The one list for the search, "What is new", a setup file and the line "moved to" at the old place
pub const NOT_SETTINGS: &[Family];    // "draft.", "view." (also how the window is laid out: "view.chats.page"), "seen", "setup", "open.", "walk.": each with one sentence why it isn't a setting

pub enum Of { All, Team(String), Project(i64), Repo(i64), Crew(i64), Account(AccountRef), Chat(i64), AddOn(i64) }     // whose setting it is, named as `What` in edit.rs names things. `AccountRef` (More AI programs, Task 2; made here if that task comes later) also names the sign-in that was on the Mac, which has no number. Repo, Chat and AddOn have no row before stages 3, 12b and 14
pub enum OfKind { All, Team, Project, Repo, Crew, Account, Chat, AddOn }
pub struct At { pub id: String, pub of: Of }                          // one setting of one thing. `id` alone is only a kind of setting
pub enum Own { Nothing, Is(Value) }                                    // what stands at this one thing itself. `Nothing`: the wider one counts, or the first
pub struct SetChange { pub at: At, pub from: Own, pub to: Own }        // `from`: what stood there when the asker looked, as in `Change`. Never only what counted
pub struct Now { pub at: At, pub own: Own, pub value: Value, pub set_at: Option<Of> }        // `value`: what counts for `at`. `set_at`: where it was set, None: it is as at first

Store::set(&self, ctx: &Ctx, by: SetBy, changes: &[SetChange]) -> Result<Vec<i64>, CoreError>;      // SetBy::{Owner, Pane, Setup, Agent(i64)}; `Pane` comes only by `Inside::freer(Vec<SetChange>)`, which stage 11's Task 11 or 12b makes, whichever is first. Until then nothing is `freer` but what is confirmed in the Mac's own window. All or none, for what the database keeps. Who may what is one function, `may_set(by, row, given)`
Store::for_the_mac(&self) -> Result<Vec<MacLine>, CoreError>;         // MacLine { line: i64, set: MacSet, to: Value }: what the Mac still has to be told, the newest of each setting only
Store::the_mac_said(&self, line: i64, said: Result<(), String>) -> Result<(), CoreError>;
Store::setting(&self, at: &At) -> Result<Now, CoreError>;
Store::settings(&self, of: &[Of]) -> Result<Vec<Now>, CoreError>;     // what isn't as at first, for these things. A list and no map: one `id` can stand in it for each team
```
```ts
useSetting(id: SettingId, of: OfFor<typeof id>): { value, own, first, setAt, isChanged, set, useWider }      // both from the table: a wrong id, or a team's setting without its team, doesn't compile
<Settings page="general" of="all" />   <Settings page="team" of={{ team: "TST" }} />           // draws the rows of a page in their order. A page can hand it a part of its own for a row
<MoreOptions page="team" of={{ team: "TST" }}>…</MoreOptions>     <About id="notices.stuck" />     <About word="pull request" />
```

**What an add-on brings along is no row here.** Its settings come with it and go with it, so they are kept in `addon_settings` (stage 14) and shown on its own page by the same part. What the pane allows is a row for each thing, with `freer: Always`: `pane.terminal` (11b), `pane.agents` (12b), `pane.wake` (5).

**One search, one list of moves, one list of other apps' words.** `web/src/screens/shell/settings-find.ts` reads `SETTINGS` and `GONE` and has no list of its own any more: `preferences/settings-search.ts` and `crew/settings-search.ts` go with this task. What other apps call our things stands in `web/src/words/elsewhere.ts` (`{ ours, theirs: ["sprint", "iteration"], opens }`: sprint finds Cycles, relay finds the carrier). `⌘K`, "Find a setting" and the guide read it, and whoever makes a new thing with a name of ours adds its line there.

`cargo test -p nonlinear-wire --features types` writes `web/src/wire/settings.ts` beside the types, as it does for them. Nobody changes it by hand.

**Whose a setting is.** `Ctx` says who asks and never what is changed, so the target always stands beside the `id`: in what is read, written, proposed, saved for taking back, linked and searched for.

**When a change can be taken back:** as long as its event is the newest one for that setting of that thing. The value alone doesn't say it: somebody can have changed it twice since, back to the same, and then it is their choice.

- *Kept as a field* (`Kept::Fields`): `Of` becomes the `What` of an `Edit`, and `edit` does the rest, with its `from`.
- *Kept as a pref:* the key is the `id` for all, and `id@project:12` for one thing. No `id` has an `@` in it.
- *One that can stand in several places* counts from the nearest: the agent's, else the project's, else the one for all. The page says where it comes from: "As in all projects". "Use the one for all again" takes the nearer one away.
- *Set here, or only seen here,* are two things, also if both show the same value. So a change keeps what stood at the thing itself before and after (`Own`), and not what counted there. "Use the one for all again" is a change to `Nothing`. Taking back a change that began at `Nothing` ends at `Nothing`: the project follows the one for all again, whatever that is by then. A value that is the same as the wider one is still set here, if somebody set it. A field that always has a value, such as a team's letters, is never `Nothing`, and a change to it is refused there.
- *A target that isn't there, or that the row doesn't know,* is refused. One in the trash is refused in the words that `things.rs` has for it ("TST is in the trash"). Its settings stay as they are and come back with it. Emptying the trash takes them along.
- *Search:* `⌘K` shows a setting once. If it is one of a team, a project or an agent, it opens at the one that is in front, else it asks which one.

**What the Mac keeps** (`Kept::Mac`) isn't in the database, so no step can hold both. "All or none" is therefore only for what the database keeps, and what the Mac keeps has a way of its own that can be gone on with:

1. `set` writes everything in one step, and for each setting of the Mac's a line in `mac_sets(line, id, wanted, event, answered_at, trouble)`. If that step fails, nothing was set and the Mac wasn't told anything.
2. Only then the app tells the Mac, looks at what stands there now, and writes the answer to the line: done, or the Mac's words.
3. If Nonlinear was stopped in between, it goes on at its next start with each line that has no answer, if no newer one is there for that setting. To tell the Mac the same thing twice changes nothing.

If the Mac says no, the rest stays saved, and the answer names what the Mac said no to, with "Try again". The page always shows what the Mac really has and never what was wanted.

**Where a setting can be saved today,** read in the code: any key of `set_pref`; a `Field` of a team, a project or a crew member; `OwnerOp::SetSecondBackupFolder`; `WindowOp::AtLogin`, which the Mac keeps. The table `settings` in the database holds what the program notes for itself, so it isn't one of them. `set_pref` takes any key at all today. After this task it takes only what has a row or belongs to a family in `NOT_SETTINGS`.

- [ ] **Step 1: Draw, and get the owner's yes.** One page in its states, from the approved `Preferences` with the little "i" of `PreferencesInfo`: `PreferencesEasy` (closed), `PreferencesEasyOpen`, `PreferencesEasyChanged` ("2 changed"), `PreferencesEasyDark`, `PreferencesEasySmall`; and `CommandSetting`, where `⌘K` finds a folded setting; and `SettingCareful`, one careful choice with its reason and what can happen, before and after it was changed. With them the tables under "The approved pages of 1b, held against this". Nothing below waits for this but Step 5.
- [ ] **Step 2: Write the failing core tests:**

```rust
every_way_to_save_is_sorted()                      // a match without "else" over every Field, OwnerOp and WindowOp: a setting with its row, or named as none. A new one doesn't compile
a_key_without_a_row_is_refused()                   // and the sentence says where the row belongs
every_family_that_is_no_setting_says_why()
every_row_can_be_saved_read_and_put_back_to_its_first()     // goes through SETTINGS, each with every value of its form, at every kind of target that it has
a_value_outside_its_limits_is_refused_in_words()
a_setting_that_is_as_at_first_isnt_named_as_changed()       // also after it was changed and changed back
every_first_setting_says_why()                     // no row without a WhyFirst, and the words aren't the name again
the_owner_can_take_every_choice()                  // goes through all rows: whatever is careful or puts an account at risk is set with one call (what is freer, from the pane), without a second question, and what can happen was on the page
no_highest_number_is_ours()                        // each Most::Fact names what it is a fact about
every_length_of_time_has_a_never()                 // in words that fit: "Never by itself", "For good", "No end". Saved as no time, never as 0 or as a very big number; and any time of one's own goes, too
until_the_setup_is_there_only_the_owner_sets()     // SetBy::Setup sets SetupToo rows only, SetBy::Agent nothing. Task 9 brings the rows that give this away
every_row_that_costs_money_has_its_class()         // and each with WhyFirst::AccountAtRisk is Owner(AccountAtRisk): moving accounts, several as one, a company's own text
the_mac_is_told_only_once_the_rest_is_saved()      // the database refuses one of 20: the Mac wasn't told anything
what_the_mac_says_no_to_is_named_and_the_rest_stays()      // 20 with one of the Mac's among them, and the Mac says no after the database has saved: 19 are set, one is named, the page shows what the Mac has, and "Try again" sets it
stopped_before_the_mac_was_told_it_goes_on()       // stopped after the step in the database: at the next start the Mac is told, once. If the setting was changed since, only the newest is told
what_costs_or_gives_rights_is_always_in_sight()    // goes through all rows: CostsMoney and GivesRights are never Folded, on or off
five_ordinary_rows_per_section()                  // at first. Only non and notification groups can fold one row. With "everything in sight" nothing is folded
one_setting_can_be_taken_back()                    // today undo refuses settings (undo_rules.rs). The event keeps before and after now, for rows only and never for a draft
every_row_has_a_sentence_of_240_characters_at_most()        // and none of the words that never stand on a page
two_teams_have_different_values_for_the_same_setting()     // read, written, listed and changed back, each without touching the other. Also two projects, two agents, two accounts
a_setting_needs_the_right_kind_of_target()         // a team's for a project, for all, for a number that isn't there: each refused in words
the_nearest_one_counts_and_says_where_it_was_set() // all, a project, an agent; taken away again from the inside out
taking_back_a_first_change_lets_the_wider_one_count_again()      // yes for all; no for a project; taken back; then no for all: the project says no, too. Also for an agent, and for a field
use_the_one_for_all_again_can_be_taken_back()      // the project has its own value again, also when it is the same as the one for all
a_target_in_the_trash_is_refused_and_keeps_its_settings()  // team, project, retired agent: nothing changes, and all is as before once it is back; gone when the trash was emptied
whoever_changes_a_setting_says_what_they_saw()     // two windows at once: the second hears what stands there now
an_id_is_never_used_again()                        // SETTINGS and GONE have none in common
every_move_leads_somewhere()                       // goes through GONE: the old name finds the new place in the search, a setup file with the old id sets the new one, and its `was_on` is a page that is there
nothing_personal_goes_into_a_file_unticked()       // Personal and everything that costs or gives rights is IfTicked, a key Never
what_is_freer_is_written_by_the_pane_alone()       // goes through all rows: the freer value from the page, the setup or an agent is refused and nothing is saved, the stricter one is taken; from the pane both
every_row_says_whose_it_is()                       // Board or Person; everything in Your profile in General is Person, Owner(Personal), IfTicked, chapter You. The name keeps its id
```

- [ ] **Step 3: Run them.** `cargo test -p nonlinear-core --test settings`. Expected: they don't compile.
- [ ] **Step 4: Implement.** `set_pref` stays for the families and calls `set` for the rest. The rows of 1b come from the tables under “The approved pages of 1b, held against this”, with the sentences that are on the pages now, word for word. `usual` in `telling.ts` becomes `first` in the table, and the list there goes. Some tests save under made-up keys ("theme", "list", "a choice that matters"). They get a family `test.`, which only the feature `testing` knows. Run: 31 passed, and all others.
- [ ] **Step 5: The two parts, in a pull request of their own first,** because others build in `parts/`: `MoreOptions` and `About`, in the gallery, and in `places` because both show text. Write the failing browser tests:

```ts
"More options says how many there are, and stays open on that page once it was opened"      // kept as open.<page>; also in a second window
"what was changed in there is counted, and the line says it"          // for this team only: another team's page says its own number
"the pages of two teams show their own values, also beside each other in two windows, and going from one to the other never shows the wrong one"
"Command K opens a team's setting at the team in front, and asks which one if none is"
"what can happen stands beside a careful choice, without a press"
"a company's rule comes only when the choice that puts an account at risk is picked: one sentence, no second question, and behind the \"i\" when the page is opened again"
"everything in sight, for all pages, with one switch, and back again"
"what is wrong right now comes out by itself"                          // the command non: gone, and there again
"Command K finds every row by its name, by its other words and by its old name"        // goes through SETTINGS and GONE: the page opens, the fold opens, the focus is on it
"a word of another app finds ours, in Command K and in Find a setting"       // goes through every line of elsewhere.ts
"the focus never lands in something folded, and closing gives it back to the line"
"every setting on every page has a sentence or an i, never both and never neither"      // goes through the pages, not only through the table
"the i opens on hover, on focus and on a press, and Esc closes only that"                 // inside a small window, Esc doesn't close the window
"a word that has an i has it at its first place on a page and nowhere else, and its text is never open by itself"      // goes through every word in about.ts
"VoiceOver hears the text as the description of the setting, once"
"a text of 240 characters fits at 960 by 640 in the widest font, at every edge of the window"
"while Nonlinear doesn't answer, the fold and the i still work"
```

- [ ] **Step 6: Implement, then go over the pages of 1b,** each with the tables under “The approved pages of 1b, held against this”: General, a project's settings, an agent's form. Then the "i" wherever a setting has no sentence: the Mac notices, light or dark, the height of a row, state, priority. In a team’s Reviews the sentences are there. Look at each page by eye, at both sizes, light and dark.
- [ ] **Step 7: `AGENTS.md`,** under "The page": every setting has a row in `crates/wire/src/settings.rs`; how to add one; what counts as one; what comes into sight by itself; that a first setting says why, and that a limit of ours is a setting; that an `id` is for ever. **Step 8:** Run every check. **Commit** in the steps above. Last: `git commit -m "web: show the easy settings first and fold the rest"`

**From here on:** whoever builds a task that makes a setting adds its row in the same pull request, says in the plan's own words whether it is in sight and why it is like that at first, and shows the page with its fold to whoever reviews.

---

### Task 1b: One list of settings, and each setting where one looks for it

The owner asked on 2027-01-01 for clearer titles and descriptions, fewer entries
“without making any one section/screen too crazy too”, and settings grouped by what
people want to do. Do this before adding another settings page. Otherwise each new
page needs a place in the old lists, words for the guide and links that we have to
move again.

**Waits for:** Task 1 and the three changes now landing, Permissions (12/15d), Chats
for long conversations (9i/7c) and Reviewers (6d/49). Move the controls that land,
with their tests. This changes the window, its menu and its words. Keep every saved
value, first choice, scope, database name and setting ID. No migration.

**Files:** Modify: `crates/wire/src/settings.rs` (Task 1), `web/src/screens/{all.ts,addresses.txt}`,
`web/src/screens/shell/{settings-find.ts,settings-side.tsx,shell.tsx,sidebar.tsx,router.tsx}`,
`web/src/keys.ts`, `web/src/words/elsewhere.ts`, `crates/app/src/{menu,app,hotkey,notices}.rs`.
Under `web/src/screens/` use the existing pages in `preferences/`, `appearance/`,
`backups/`, `practice/`, `crew/`, `chats/`, `house-rules/`, `tools/`, `keys/`,
`team/`, `yours/`, `templates/`, `rules/` and `project/`. Guide and recovery files
in Step 21. Test: `web/src/screens/shell/screen.test.ts`, `web/src/guide/articles.test.ts`,
`crates/core/tests/settings.rs` and `web/tests/settings-side.spec.ts`.

- [ ] **Step 1: Put each row on its page.** Use parts 1 to 5 of [One page, several plans](2026-12-28-one-page-several-plans.md#1-settings)
  as the table of pages and settings, in order. In Task 1’s table give each page a
  group, order, address and sections, each setting a section and focus target.
  Derive `all.ts` pages, the left list, Find a setting, the command menu and guide
  paths from those same rows. Bring along words, choices, `behindPage`, focus labels
  and missing-item messages from both `settings-search.ts` files as Task 1 replaces
  them. Use `GONE` for moves and `elsewhere.ts` for other names. Don’t register a
  section, detail window or future page as another entry. Count the eleven pages
  of the move separately from later additions. If Token use has already landed
  with 9i/7b, keep it under Agents and share the long-chat control.
- [ ] **Step 2: Open Settings.** Add Settings… with ⌘, to the Mac’s Nonlinear menu.
  The menu, shortcut, command menu and Settings below Trash open the same area at
  General. Use Settings in titles, shortcuts, spoken names and messages. Keep the
  left list together at every width, with Back to app, search, Waiting on you and
  the shift strip. Preserve the return place, scroll and focus across page changes.
- [ ] **Step 3: Keep important choices in sight.** Apply the five ordinary rows of
  Task 1 to each section. Never fold rights, spending, possible loss, a changed
  choice that weakens a protection or a current problem. Include detail windows.
  Keep long lists short with the existing list controls. Count only what is folded.
  Keep the fold for `non` and for each notification group’s extra choices
  even if only one is left. “Show everything in sight” opens them all.
- [ ] **Step 4: General.** Keep Your name first, then When Nonlinear opens, Keyboard,
  Writing and Setup. Move Word count while editing from Docs, keeping the same
  editor switch. Keep skipped steps, Dismiss and Practice together. Practice still
  opens its own window with import, report, editing rights and discard. Fold the
  Terminal tool while it works. Bring its status and Link non into sight on trouble.
- [ ] **Step 5: Appearance.** Replace the top tabs with one scroll through Theme,
  Colors, Fonts, Icons and row height. Press a swatch in the row to open its picker.
  Keep the live preview, contrast choices, saved looks, font files and built-in
  look recovery. Each former tab still has a focus target.
- [ ] **Step 6: Notifications.** Move the Mac permission bar and all of `telling.ts`
  out of General. Follow the [Notifications table](2026-12-28-one-page-several-plans.md#notifications).
  Replace the first nine across the whole page with three visible choices per
  group. Keep these in sight when the group is off. Show each as off and say
  “Off for this group”. Put the others under the group’s More options. Use the
  existing switches for the group’s state and keep the current first values.
  Keep the permission request, Open System Settings and return check together.
  Changing a Mac switch leaves Inbox, Waiting on you and individual bells alone.
- [ ] **Step 7: Search.** Keep word search available when Search and briefings is
  off. Follow it with Find by meaning and Folders to search. Group the 18 optional
  controls as Reading texts, Matching results and For agents. Preserve every unit,
  reset, limit and warning. Bring out a choice that grants access and any warning
  about where a model may send text. Folder search grants no agent access.
- [ ] **Step 8: Backups.** Keep the existing page and restore flow intact, including `go_back`. Keep the
  name Backups until Where work is saved adds storage on this page. Then keep
  Backups as a search word for Backups and storage.
- [ ] **Step 9: Permissions.** Keep the incoming choices, effective sources,
  durations, expiry, conflict rule, exceptions and Apply to all… preview. Keep the
  warning that Codex access can outlast Go ahead. Remove the extra By AI entry
  from `LiveSettingsSide`. Keep By AI below All chats in Permissions, reachable
  by search and “Set permissions by AI…”. Move the existing sidebar case in
  `web/tests/permissions.spec.ts` to this section. Keep Teams and Agents in sight.
  Finish with Folders that name an agent, including the switch, prior answers
  and open questions from `crew/folders-page.tsx`.
- [ ] **Step 10: Chats and memory.** Use one global When a conversation gets long
  from `chats/fill.tsx`. Remove the duplicate from Crew. Show the threshold, units,
  timing and handoff preview when applicable. Move the global Memory and rule files
  controls from Crew next, then `chats/keep.tsx` with the counts and confirmation
  before anything moves to Trash. Use the same controls and inherited values in
  projects, agent profiles and chats at the scopes each supports.
- [ ] **Step 11: Rules.** Keep the editor, For every agent, For some agents and the
  preview of what an agent gets. Keep the selected recipient and project. The
  team’s Automations still opens its own editor.
- [ ] **Step 12: Tools and skills.** Keep the Tools and Skills views, comparisons,
  accounts and instructions. The add-ons plan adds a section here later.
- [ ] **Step 13: AI accounts.** Keep Your plans first and API keys and spending
  next, with their existing dialogs. End with Activity from each program. Move
  the hook controls with their file previews, approval and removal warnings.
  Leave room on each account and key row for programs/10.
- [ ] **Step 14: Local models.** Keep discovery, add, start, stop, unload, hide,
  reconnect and each program’s settings. Show the simultaneous model limit and
  keep network, port, sandbox, file and memory warnings beside the choices.
  Keep Local models in the list under AI. On each model running elsewhere,
  show where it runs and what goes there on the row itself, using stage 12’s
  wording. A heading for the whole computer is insufficient.
- [ ] **Step 15: Put Crew back in the app.** Use Crew at the sidebar’s foot and
  keep the main sidebar beside it. Keep Add an agent, profiles, sign-on, shifts,
  moves, pause, stop, retire and reactivate. Keep Talk between agents here until
  How agents work takes it. Both searches find Crew and Add an agent with “Opens
  in the app”. A link from an agent still opens that agent.
- [ ] **Step 16: Open Worktrees outside Settings.** Use the existing list from
  Folders on this Mac in a linked repository, the command menu, an agent’s page
  and the count that can go. Move `WaitHours` for quiet time to the repository
  beside its folders. Keep the separate wait for late checks under Merging.
- [ ] **Step 17: Give each team its own left list.** Replace the tabs with General,
  Planning, Issue fields, Templates, Reviews, GitHub and Automations. Move Triage,
  Required before moving to To do, Estimates and Cycles into Planning. The Triage
  row in Statuses shows the value and opens that one switch. Put Statuses, Labels
  and Custom fields together. Take Templates out of More options. In Reviews
  separate What counts as done, Who may review, Review before pull requests and
  Exceptions. Only the third starts reviews. Keep the reviewer order, fallback,
  count, prices, differences and project choices. Keep GitHub and Automations
  with their existing editors and drafts.
- [ ] **Step 18: Keep a project on one page.** Details, Permissions, Chats and
  memory, Reviews, Trash. Fold Color, Priority, Labels and Name in this project
  under Details. Show the effective review choices and open the team’s Reviews
  with this project selected. Keep the way back to the project.
- [ ] **Step 19: Carry old addresses and names forward.** Resolve the old address
  and any more specific setting before opening the page. Use `addressOf` and the
  shell’s existing focus and return handling. An old detail wins over the page’s
  first row. Open the fold, wait for the row and focus it, or say why it is absent.

| Old address or selection | Where it opens |
|---|---|
| `/preferences`, `/preferences/general` | General. `tell-me` and individual Mac notices open Notifications. |
| `/preferences/look` | Appearance. `part=colors`, `fonts` and `icons` open the corresponding section. Keep `look=built-in`. |
| `/preferences/docs`, `/preferences/practice` | General > Writing > Word count while editing, or General > Setup > Practice with the existing import, report or `away` selection |
| `/preferences/finding`, `/preferences/backups`, `/preferences/permissions`, `/preferences/chats` | Search, Backups, Permissions, Chats and memory > When a conversation gets long |
| `/preferences/permissions?group=ai` | Settings > Permissions > By AI. Focus `by-ai`. If the choices do not apply, show why at that heading. |
| `/crew`, `/crew/crew` | Crew. Keep `agent`, `room`, Add an agent, Retired and `talk=change`. `chat-context` opens Memory and rule files and `long-chat` opens the long-chat setting. |
| `/crew/folders`, `/crew/conversations`, `/crew/hooks` | Permissions > Folders that name an agent, Chats and memory > Chat history, AI accounts > Activity from each program |
| `/crew/accounts`, `/crew/models`, `/crew/rules`, `/crew/tools` | AI accounts including `api-keys`, Local models, Rules with `for`, `gets` and `at`, Tools and skills with `show=skills` or `tools` |
| `/crew/worktrees` | Worktrees, or the repository’s quiet time when that row was requested |
| `/team/:team/settings` and `/general` there | General. Triage, estimates and cycles open Planning. |
| `statuses`, `labels`, `fields`, `templates`, `proof`, `github`, `automations` there | Corresponding section in Issue fields, Templates (keep `template` and `scope`), Reviews, GitHub (keep `git` for Merging or the repository), Automations (keep `automation`). Triage requirements from Proof open Planning. |
| `/project/:project/settings` | The same project and selected row, including folded details |

Keep old page names, titles, synonyms and program terms in Find a setting and ⌘K,
including Preferences, Crew and accounts, Docs, Finding, Chats, Hooks, Proof, Your
own models, Agent names in folders, Memory and rules, Bypass permissions and Full
Access. Preserve bookmarks, history and native links. Regenerate `addresses.txt` as
in `AGENTS.md`, keeping old routes accepted by the server.

- [ ] **Step 20: Change the words together.** Apply this table to headings, controls,
  hints, confirmations, search results and spoken text. Use [How Nonlinear talks](../../how-the-app-talks.md).
  An old fragment identifies the line. Keep the rest, including amounts, warnings
  and program-specific limits. Where a landing change already uses the new words,
  keep it. Brackets stand for actual values.

| Where | Now | Use |
|---|---|---|
| Navigation | Preferences · Crew and accounts | Settings · Crew |
| More options | You don’t need these. Everything works without them. | Keep just More options and the count. |
| General | The non command | Terminal tool (`non`) |
| Notifications | Notifications from Nonlinear are turned off in its settings. | Notifications for Nonlinear are off in macOS System Settings. |
| Appearance | Theme and colors · Custom colors · Icons and rows | Theme · Colors · Icons and row height |
| Search, page | Finding | Search |
| Search, switch | Finding · With this off, search goes by words. The map and suggestions for briefings are off. | Search and briefings · When this is off, you can still search by word. The page map and briefing suggestions are off. |
| Search | Turn on Finding first. | Turn on Search and briefings first. |
| Find by meaning | Also finds what says the same thing in other words. | Find results with a similar meaning, even when the words differ. |
| Find by meaning | Get it ready · Read everything again | Download search files · Read all texts again |
| Reading texts | Who reads the texts | Search model |
| Search model | It answers on this Mac. Nonlinear can’t see whether it asks somebody else. | This program runs on your Mac. Nonlinear can’t tell whether it sends your text or searches elsewhere. |
| Reading texts | Read new texts · Passages at once | When to read new texts · Passages to read at once |
| Reading texts | Memory in MB · Quiet minutes before stopping | Memory limit (MB) · Stop after this many idle minutes |
| Reading texts | Wait for a question in milliseconds | How long a search may take (milliseconds) |
| Reading texts | Words in a passage | Words per passage |
| Matching results | Share of words · How close by meaning | Share of search words that must match · Minimum match by meaning |
| Matching results | Hits from each list | Results to check from each list |
| Matching results | Add to each place | Number added to each rank · A larger number gives more weight to results in both lists. |
| Matching results | Hits per outside author | Most results per outside author |
| For agents | Map of the pages · Map size in bytes | Include a map of the pages · Page map size limit (bytes) |
| For agents | Pages in a briefing · Pages at most | Pages to include in a brief · Most pages per brief |
| For agents | Include the passage · Hits for an agent | Include the matching passage · Most results for agents |
| Permissions | When a project and an AI don’t match | When project and AI permissions differ |
| Permissions | Go ahead is also called Bypass permissions or Full Access. | Some AI programs call Go ahead “Bypass permissions” or “Full Access.” |
| Permissions | By team or by agent · [count] [items] override the default | Teams and agents · [count] [items] use their own settings |
| Chat and project | Without asking · Project permissions · What your agents can do · What [agent] can do | Permissions · Permissions · Permissions for all chats · Permissions for [agent] |
| Inherited choices | Default from [source] · [value] / [value] (default from [source]) / Default from [source] | Default · [value], from [source]. For example, “Default · Ask me for the risky things, from this project” |
| Folder trust | Agent names in folders | Folders that name an agent |
| Folder trust | A file can name one of your agents. You decide which folders can use that name. | A folder can contain a file that names one of your agents. Choose whether to trust that name. |
| Folder trust | Ask once per new folder | Ask before trusting an agent name in a new folder |
| Long conversations | Only after the program shortened it [N] times | After the AI has shortened the conversation [N] times |
| All agents, project, agent and chat | Memory and rules for all agents · Memory and rules | Memory and rule files |
| Memory and rule files | Work in a project · Just talk · As in its own app | Project chats · Chats without a project · Use the AI program’s settings |
| Project chats | In project chats, only Codex supports read-only memory. Other programs turn memory off if you choose Read only. Only Claude Code can ask before saving memories. | In project chats, Read only works only with Codex. Other programs turn memory off instead. Only Claude Code can ask before saving memories. |
| Agent | Default uses the project’s setting, if there is one. Otherwise, it uses the setting for all agents. | Default uses the choice and source shown here. Choose another value for this agent. |
| Chat | Use settings from · Everything there is to set… | Use this agent’s settings · More model settings… |
| Memory | Codex keeps one memory for your whole account on this Mac, so something it learns in one project can come up in another. You can turn it off for a project, but a project can’t have its own. | Codex shares memories across projects on this Mac for the same account. You can turn memory off for a project. You can’t give it separate memories. |
| Chat history | Choose how long to keep copies you marked for a time limit. Original files and conversations you brought in for good stay as they are. | Choose how long to keep temporary copies of imported chats. Original files and chats you kept for good stay as they are. |
| Chat history | Also chats that began here | Include chats started in Nonlinear |
| Tools and skills | Check now · Set up each account separately, then choose Check now here. | Refresh · Set up each account separately, then choose Refresh here. |
| Tools and skills | Check now reads local settings again. It starts nothing and doesn’t check sign-ins. | Refresh reads local settings again. It starts nothing and doesn’t check sign-ins. |
| Tools and skills | Use it everywhere | Show how to set up other accounts |
| Tools and skills | Tools are also called MCP servers. A plug-in can include tools and skills. | Tools let agents use other programs and services through MCP servers. Plug-ins can include tools and skills. |
| AI accounts | API keys · Set all-keys limit… · [amount] in flight | API keys and spending · Set a limit for all keys… · [amount] reserved for requests in progress |
| Other service | Connect any compatible API endpoint by base URL. | Connect a compatible AI service using its web address. |
| Other service | Base URL · Use the service’s API base URL (often ending in /v1). | Service address (base URL) · Paste the address from your provider’s guide. It often ends in `/v1`. |
| Other service | API format · Chat Completions · Authentication | API message format · OpenAI Chat Completions · Does this service need a key? |
| Hosts | Only allow these host slugs (optional) · Comma-separated host slugs. Leave blank to allow any matching host. | Allowed host IDs (optional) · Enter the provider’s host IDs, separated by commas. Leave blank to allow any matching host. |
| Hosts | Preferred host order (optional) · Only zero-retention hosts | Try these hosts first (optional) · Only hosts that keep none of your data |
| AI accounts | Hooks · Hooks let a program report agent activity automatically so the issue stays claimed. | Activity from each program · Automatic updates (hooks) let AI programs report when agents are working so their issues stay claimed. |
| Activity | Add hooks… · Remove hooks | Enable activity updates… · Remove activity updates… |
| Activity | This takes out the hooks of every Nonlinear, the old ones too. | This removes the hooks for every copy of Nonlinear, including older copies. |
| Activity | GLM uses the hooks of the program you chose. | GLM uses the hooks of the program you run it in. |
| Activity | If `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set in Terminal, activity from these hooks won’t appear here. The hooks still work. | If `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set in Terminal, the hooks still work, but you won’t see their activity here. |
| Reading an outside list again | Check again (hook status, Worktrees, GitHub data) · Look again (models) | Refresh. Keep Check again for an actual check, including a connection test. |
| AI | Your own models · On this Mac, you choose what runs each model. Nonlinear downloads nothing. | Local models · AI models that run on a computer of yours, without an account. |
| Add a model | What shall run it? | Which program should run this model? · Nonlinear doesn’t download models. |
| Add a model | Choose a GGUF file for llama-server. | Choose a downloaded model file (.gguf) for llama.cpp. |
| Local models | Models at once · More options (opens the editor) · Put away · Bring back | Most models running at once · Model settings… · Hide model · Show model |
| Model settings | Choose the matching GGUF projector so this model can read pictures. · Choose projector file… | Choose the matching vision file (.gguf) so this model can read pictures. · Choose vision file… |
| Model settings | Back to the usual · Back to the model’s own · Save and start again | Reset to starting values · Reset to the model’s settings · Save and restart model |
| Local models | This program allows requests from unknown web pages. Check its CORS settings. | Unknown websites can send requests to this program. Check which websites it allows in its CORS settings. |
| Talk between agents | Agents may write to everybody at once | Allow agents to message everyone at once |
| Talk between agents | Hears from other agents at most · Two agents back and forth at most | Notifications from other agents per hour · Maximum exchanges between two agents |
| Talk between agents | Hears only you once its plan is | Notify agents only about your messages after [percent] used. With programs/10, “Nearly used up at” on AI accounts. |
| Worktrees | Can go · Stays · Can’t tell | Can be removed · Keep · Couldn’t verify |
| Worktrees | This worktree has submodules. | This worktree contains linked repositories (submodules). |
| Folders on this Mac | Wait before a worktree counts as quiet | How long a worktree must be quiet · With Never, a folder can count as finished while someone is still working in it. |
| Planning | What agents find waits there first · Who sorts it | Put issues agents file into Triage first · Who may sort Triage |
| Templates | Default for | Use automatically for |
| Team settings | Proof · Who reviews completed work? | Reviews · What counts as done |
| Reviews | Who checks an agent’s work (section) · Exceptions by project or work type | Who may review · Exceptions. Keep “Who checks an agent’s work” on the choice itself. |
| What counts as done | When an agent finishes work or a qualifying pull request merges, the issue moves to Done if all requirements are marked as met. Otherwise it needs a check. | When an agent finishes work or a qualifying pull request merges, Nonlinear checks the requirements. If all are marked as met, the issue moves to Done. Otherwise it needs a check. |
| Who may review | Applies to “Another agent”. “Checks” uses the requirements above. “You” always requires your review. | This choice applies to “Another agent.” “Checks” uses the requirements above. “You” always means you review the work. |
| Who may review | “Done” then only means that an agent said so. | With No review, an agent can mark the work done without another review. |
| Pull requests | Same as issues · Nonlinear saves this choice. It doesn’t start a review. | Default · [value], from finished issues. This sets who may review. To start reviews automatically, turn on Review before pull requests. |
| Review before pull requests | Use team settings · If one can’t, take the next | Default · [value], from [team] · Use the next available reviewer |
| Reviewers | Reviewers only read the change. The writer can’t review it. | Reviewers can read the change, issue and requirements. They can’t edit the change. The agent that wrote it can’t review it. |
| Reviewers | Each review uses the reviewer’s plan or key. | Each review uses the reviewer’s AI plan or API key. |
| Reviewers | Reviewers receive the change, the issue and its requirements. Adding a paid reviewer lets it use the key up to its limit. | Reviewers receive the change, the issue and its requirements. A paid reviewer can spend up to the API key’s limit. |
| Exceptions | The nearest counts: the type in this project, the project, the type in [team], [team]. | Nonlinear uses the first match in this order. Work type in this project, project, work type in [team], then [team]. |
| GitHub | GitHub isn’t asked here · This copy of Nonlinear asks GitHub nothing. | GitHub is unavailable in this copy · This copy of Nonlinear doesn’t connect to GitHub. |
| Merging | The agent that has the issue · That agent, after my yes | The agent working on the issue · That agent, after I approve |
| Merging | How does the work go in? · Every saved step stays · All steps become one | How to merge changes · Keep every commit (merge commit) · Combine changes into one commit (squash) |
| Merging | And if a repository has no checks? · Waits for a look · Counts as fine | If a repository has no checks · Wait for a review · Treat as passed after five minutes |
| GitHub | When a pull request finishes an issue · Done if proven | How pull requests change issue status · Done if requirements are met |
| Repository | Whose pull requests count here · In public repositories | Whose pull requests can move issues · What appears publicly on GitHub |
| Repository | Files and folders tools can make again | Files and folders your tools can recreate |
| Project details | Mark | Color |

- [ ] **Step 21: Move the guide in the same change.** Update `web/guide/articles/`,
  `web/src/guide/{chapters,names}.ts`, `docs/guide/` and `docs/how-the-app-talks.md`.
  Keep old article links and search words. Change every direction in the app, including
  Mac messages, `crates/core/src/{error.rs,backup_notices.rs,before_start_read_me.txt}`
  and the in-app recovery route in `AGENTS.md`. Leave the manual recovery route for a
  failed start intact. Keep `crates/server/tests/read_me.rs` and
  `web/src/screens/backups/in-the-app.test.ts` in step.
- [ ] **Step 22: Run the existing tests with the moves and these four checks only.**
  Extend existing cases where they already cover part of the check.
  - `every_old_address_opens_its_setting` walks the pre-move addresses and row targets,
    including the selections above, and checks the actual open section and focus.
  - `every_path_in_the_app_and_guide_exists` resolves every written path, including
    arrows, through the built pages and sections. Distinguish directions for other
    programs such as Codex’s own Settings. Fail with the file and path.
  - `more_options_never_hides_rights_money_or_loss` extends Task 1’s visibility check
    through nested controls, weakened protection and present trouble.
  - `the_list_and_both_searches_work_by_keyboard` visits every entry, finds old and
    new names, opens folded rows, follows links out and returns to the prior focus.
- [ ] **Step 23: Commit.** `git commit -m "app, web: bring settings together and keep old links working"`

---

# Part two: a copy for another Mac

It can come any time after 1b's Task 20. It has to be there before anybody but the owner uses Nonlinear.

### Task 2: The certificate, and a trial of the signed app

**Files:** Create: `docs/guide/signing.md`, `docs/notes/signing-trial.md`. Trial code goes into the scratch folder and isn't committed.

- [ ] **Step 1: Write `docs/guide/signing.md`,** for the owner, one small step after the other, with where to click and what one should see. No name in it, and no picture with one. It also has the second key, which Task 4 needs, and the second user account of Task 3.
- [ ] **Step 2 (owner): Look up whose name it is.** On Apple's page of your membership: "Individual" or "Organization", and the name beside it. That name is what others can read. Answer question 1. **Don't tell an agent the name, and don't write it anywhere here.** "It is mine" or "it is the organization's" is enough.
- [ ] **Step 3 (owner): Make the certificate** "Developer ID Application". Only the "Account Holder" of the membership can. There can be five, so a mistake isn't bad. Then save a copy of it with its key and a password where your passwords are. Whoever loses it makes a new one. Whoever leaks it has to call it back, and then no app that was signed with it opens any more.
- [ ] **Step 4 (owner): Let the Mac remember the sign-in for Apple's check.** `xcrun notarytool store-credentials` asks for it and keeps it in the Keychain under a name of ours. The guide has the line to paste. No agent sees what you type.
- [ ] **Step 5: The trial,** with a build under the identifier for tries (`--trial`) and `HOME` set to a folder for tests. The owner's Mac asks for the certificate's use, so the owner presses once. Write down for each what happens:

| Question | What the pages say | If it doesn't work |
|---|---|---|
| Does the app run with the *hardened runtime*, which Apple's check asks for? The web view, the server, notices, the Keychain | It "doesn’t affect the operation of most apps", but forbids programs that write themselves while they run. The web view is Apple's own process, so ours should need no exception. *Not said for our case* | The one exception it needs, and no other |
| Can the signed app start other programs: the login shell, `git`, `gh`, `non` inside it? | Exceptions belong to each program by itself. **Nothing on what a program inherits that is started and not loaded** | Name what fails. A program of its own between them |
| Can it start `claude` and `codex`, and do these still reach the folders they work in? | *Not said.* The Mac may ask in the name of Nonlinear | One sentence in the setup before it asks |
| Terminal for a sign-in (`desk.rs` opens a small script) | Controlling another app needs an exception; opening a file may not | The exception for that |
| Does the first signed version keep what the Mac allowed the old one: notices, login item, Keychain, folders? | **No, as far as Apple says.** An app that was signed without a certificate is another app for the Mac with each build. A signed one is known by its identifier and its team | Say so beforehand. Undo the old ones first, where that can be done |
| Does the second signed version keep it? | Yes: this is what the "designated requirement" is for | Stop, and look into it |
| Is the time in the signature Apple's own? | Apple asks for it. `codesign -dvv` shows "Timestamp", and "Signed Time" if it isn't | `--timestamp` in our own script |

  The third row starts the owner's programs. Try it with small stand-ins first. **(owner)** Then start one conversation yourself, from the signed trial app, in a folder for tests.
- [ ] **Step 6: Commit** the guide and the notes. `git commit -m "docs: say how the app is signed, and what the trial showed"`

### Task 3: A Mac with nothing on it

**Files:** Create: `crates/app/src/place.rs`. Modify: `login.rs`, `link.rs`, `start.rs`, `web/src/screens/{welcome,crew,github}/`. Test: `crates/app/src/place_tests.rs`, `web/tests/nothing.spec.ts`

**What is there already:** `git.rs` never starts Apple's stand-in for `git`, which would open a window that offers to install developer tools. `login.rs` knows the folder from which the Mac runs an app that nobody has moved yet, and refuses to start from there at login. `link.rs` asks it too.

**Interfaces, produces:** `place::look(app: &Path) -> Place` with `enum Place { Good, Passing, OnTheImage, Downloads, CantWrite }`, pure over what it is given.

- [ ] **Step 1: Write the failing tests:** the app is opened from the disk image, from Downloads, from the folder that the Mac makes for one time, from `/Applications`, from `Applications` in one's own folder, and from a folder where one can't write: each says what is so there. "Move it into your Applications folder, and open it from there" is advice. It comes before the database is made, so nothing is begun twice, and "Run it from here" goes on. The link for `non` and the login item can be made in every place that stays. Only the Mac's own one-time folder can't have them, and the page says why. Each thing that can be missing, by itself and all together: no AI program, none signed in, no `gh`, not signed in to GitHub, no `git`, no developer tools, no iCloud Drive, no internet, a user who isn't an administrator, `~/.local/bin` that isn't there or that no shell looks into, a full disk. For each: Nonlinear opens, says in one sentence what doesn't work without it and how to get it, and "later" always works. **No window of the Mac comes up that nobody asked for.** An agent still finds `non` where its shell doesn't look into that folder, because the hooks and the text to sign on name the whole path.
- [ ] **Step 2: Run, implement, run.** **Step 3 (owner): Make a second user on this Mac,** in System Settings, for tests. An agent can't. It is the nearest thing to a fresh Mac, and Tasks 4, 5, 8 and 15 use it too. Take the downloaded kind of file: made at GitHub, opened from Downloads. `docs/guide/signing.md` says how.
- [ ] **Step 4: Commit.** `git commit -m "app: say where the app is best kept, and what works without the rest"`

### Task 3b: It starts again by itself after a crash

**Files:** Create: `crates/app/src/again.rs`. Modify: `start.rs`, `login.rs`, `web/src/screens/preferences/`. Test: `crates/app/src/again_tests.rs`, `web/tests/again.spec.ts`. **Waits for:** stage 1b's Task 20

Until this is built, the app starts at login and by hand (1b, "Decisions made in this plan"). An agent whose Nonlinear is gone is told so and goes on without it. That stays so for a crash that no start can mend.

The switch belongs in Settings > General > When Nonlinear opens.

**What it holds to:** the start after a crash is an ordinary one. It uses the same lock and the same look at the database as each start, so there are never two. It gives up after three tries within ten minutes, because a copy that a safe start made is gone after 20 more cut-off runs ([the design](../specs/2026-12-25-safe-start-design.md)). Then it says so and waits for a press.

- [ ] **Step 1: Read first,** on Apple's own pages, how an app that isn't sandboxed is started again after a crash, and by whom. Try it with the built app: ended by force, crashed, quit by hand, a new version put in, the Mac shut down. Write down what the Mac says in each case. If it can't tell a crash from quitting, this task ends with a sentence in Settings.
- [ ] **Step 2: Write the failing tests:** `ended_by_force_it_is_back_within_ten_seconds`; `quitting_is_no_crash`; `an_update_and_a_shutdown_are_no_crash`; `the_fourth_time_it_stays_down_and_says_so`; `two_starts_at_once_give_one_app`; `it_starts_nothing_that_the_owner_stopped`; "Start again after a crash" stands in Settings under "This Mac", is on at first, and can be turned off; after a start of this kind one quiet line says when it was gone and for how long.
- [ ] **Step 3: Run, implement, run.** **Step 4: Commit.** `git commit -m "app: start again after a crash, and give up after three tries"`

### Task 4: One file to download

**Waits for:** Task 2, and an answer to question 1.

**Files:** Create: `.github/workflows/release.yml`, `scripts/release/{sign,latest,test-release}.sh`. Modify: `crates/app/tauri.conf.json` (the version, and the public half of the second key; nothing about Apple's signature), `scripts/build-app.sh` (`--unsigned-for-release`, `--sign`, and a Mac with an Intel chip, which it refuses today), `AGENTS.md`. Test: `scripts/release/test-release.sh`, with small stand-ins for `codesign`, `xcrun`, `gh` and `hdiutil` that say what they were asked and print `SIGNER-MARK`

**How it goes:**

1. A tag such as `v0.2.0` on `main` starts `release.yml`. It builds the app for both kinds of chip on GitHub's Macs, runs every check on each, and keeps it with its checksum and GitHub's note of the commit (`actions/attest`). It has no secret, and it makes no release.
2. The owner runs `scripts/release/sign.sh v0.2.0`. It fetches that build and asks GitHub whether it really came from that commit of this repository (`gh attestation verify`).
3. It signs `non` first and then the app, each with the hardened runtime and Apple's time. It sends the app to Apple's check, waits, and attaches the answer.
4. It makes the disk image from that app, signs it, sends it too, and attaches the answer there as well. Tauri's own bundler signs the image but sends only the app, so this is our step.
5. It makes the file for updates, signs it with the second key and its version along with it (`--app-version`; the command line that we pin, 2.13.1, has that), and writes `latest.json` and the list of checksums.
6. It puts all of it into a **draft** on GitHub. The owner publishes it on GitHub's page, or calls the script with `--publish`. The first one that is published has Task 5 in it. An app without that can't look for the next one.

- [ ] **Step 1 (owner, once, if you like):** switch on "immutable releases" for the repository. I recommend it, because one row of the table of attacks rests on it. The page of a release says whether it is one that can't be changed, and the script that makes the draft says it before the owner publishes: "This release can still be changed afterwards." GitHub's page on them says what they do and points to another page for how. Read that first. Then nobody can swap a file after it was published. That is why everything has to be in the draft before.
- [ ] **Step 2 (owner): Make the second key,** with `cargo tauri signer generate`, as the guide says, with a password. Keep it where the certificate is, and once more somewhere else. **If it is lost, nobody who has the app can ever get an update from it.** They would have to download the app anew. It is needed here already, because the first release has to be signed for updates, too. The program that makes it is Tauri's command line, which we have, and not the plugin of Task 5. The public half goes into `tauri.conf.json`.
- [ ] **Step 3: Write the failing tests:**

```sh
the_name_is_nowhere                     # SIGNER-MARK: not on the screen, in a file that stays, in latest.json, in the draft's text, also when each tool fails
a_build_from_another_commit_is_refused  # and one from a fork, one without a note, one with another checksum
it_stops_at_the_first_thing_that_fails  # and says which and what to do; nothing is in a draft by halves
running_it_again_goes_on_or_begins_anew # stopped after each step
the_inner_program_is_signed_before_the_outer
no_time_of_apples_no_release            # "Signed Time" in the answer
apples_no_is_shown_in_words             # its log is read, also after a yes: it can hold warnings
it_publishes_only_with_publish          # without the word there is no call that would
ones_own_build_can_be_signed_too        # --own-build: for whoever builds a copy of their own. It says that GitHub knows nothing of it
the_intel_file_says_not_tried_yet       # on the page, in latest.json's text and in the app's Version
a_version_is_never_used_twice
without_the_second_key_nothing_begins   # asked for before the build is fetched, and never printed; its password neither
the_file_for_updates_fits_the_public_half   # the one in tauri.conf.json; with another key it stops, and there is no draft
the_version_is_signed_along             # reads the signature: without a version, or with another one than the tag, there is no draft
the_workflow_has_no_secret              # reads release.yml: only contents: read, id-token: write, attestations: write
```

- [ ] **Step 4: Run, implement, run.** First look whether everything that ships can be built for Intel: each package, `non`, the icons. If one can't, that is the fact that the page names. Tools that others have made come first: `cargo tauri bundle` for the disk image if the trial shows that it leaves a signed app as it is, otherwise the Mac's own `hdiutil`. On GitHub's machines the places of the icons in the window aren't kept, as Tauri's page says. That is one more reason to make the image on the owner's Mac.
- [ ] **Step 5: Look at a finished draft as somebody else would.** In the second user account: download with Safari, open, drag, open. Then once more with the internet off before the first start. `spctl -vvv --assess --type exec` says yes. The Mac's question names Apple's check. The licenses are all inside.
- [ ] **Step 6: Commit.** `git commit -m "scripts: build the app in the open and sign it on the owner's Mac"`

### Task 5: New versions

*(The guide, 2026-12-29: as drawn in `GuideNew`, each line of "What is new" leads to an article of [the guide](2026-12-29-the-guide.md) by its ID, and its head to the book in Docs. In the signed `news` a line ends with `[Read more](guide:claims)`, the form that the articles have for a link, and the script that writes the news from the notes refuses an ID that no article of this version has. A line without one, or with one that this Mac doesn't know, is shown as plain words. The same holds for the head as long as Docs isn't built. The articles come with each version, so they always fit the one that runs.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28 asks for one first choice for "Look for new versions" here and in "One page, several plans", adds "Only versions that are a week old", and lets "What is new" begin with what moved (`GONE`).*

**Waits for:** Task 4, which has made the second key and signed a file for updates with it, and 1b's going back to a backup.

**Files:** Create: `crates/app/src/update.rs`, `web/src/screens/preferences/new-versions.tsx`. Modify: `desk.rs` of the server and of the app, `crates/wire/src/window.rs`, `quit.rs`, `outside.rs`, `tests/rules.rs`, `settings.rs`. Test: `crates/app/src/update_tests.rs`, a try in `tests/tries.rs`, `web/tests/version.spec.ts`

**Interfaces, produces:** `WindowOp::{Version, LookForVersion, GetVersion, PutInVersion}`; `Desk::version(&self, step: VersionStep) -> Result<VersionState, String>`; `enum VersionState { Newest { at: Ms }, There { version, news: String }, Getting { of: u64, have: u64 }, Ready { version }, CantHere(Place), Trouble(String) }`; `WindowOp::GoBackTo { version }`; and four rows:

| Row | At first | Else | Who |
|---|---|---|---|
| `version.look` | Never. Careful: GitHub sees the internet address | Each day · every so many hours | `Owner(Personal)`: the setup asks. In sight |
| `version.put_in` | I press. Careful: agents may be at work | When I quit · when nobody is at work | `SetupToo`. Folded |
| `version.from` | This project's page, with its key | An address and a key of somebody's choice | `Owner(GivesRights)`. In sight |
| `version.backup_first` | Yes. Careful: it is the only way back | No | `SetupToo`. In sight |

- [ ] **Step 0: Look at the release that gets pinned, before anything else.** This plan read `tauri-plugin-updater` at the newest state of its branch. Pick the release, and read these two in *its* source, as cargo keeps it: that the version is signed along and checked (`requireSignedVersion`), and that the app is put in by one step where the disk can, else by two renames with a way back. Write into this plan which release it is and what was found. **If one of them isn't in it, no test is written yet:** take a newer release that has it. If there is none, Nonlinear does it itself (compares the version in the signed file with its own before anything is put in; puts the app in by one rename and keeps the old one until the new one has started), and that comes to the owner first. The tests `an_older_version_is_never_put_in` and `a_stop_at_any_moment_leaves_one_whole_app` run against the pinned release and never against a stand-in.
- [ ] **Step 1: Write the failing tests:**

```rust
nothing_is_asked_before_somebody_wants_it()        // no request to anybody, with the setting off, for a day of the test clock
it_looks_as_often_as_was_chosen()                  // each day or every so many hours, and once and not twice after waking
only_the_address_that_is_set_is_ever_asked()       // and what it forwards to. Another one needs its own key: with the old key its file is refused
no_page_can_start_it()                             // rules.rs: the plugin is there, and no window has a right to it
an_older_version_is_never_put_in()                 // by itself: also if latest.json calls it newer, because the version is signed along
the_owner_can_go_back_to_an_older_one()            // from the list, with what isn't in it then: the backup from before that update comes with it, after a backup of now
a_file_with_another_signature_is_refused()         // one byte changed; signed with another key; the signature of another file
a_backup_comes_first_and_without_one_it_asks()     // "The disk is full, so there is no backup. Go on without one?" And with the row on No it doesn't ask
it_puts_in_when_the_owner_chose_it()               // a press, when Nonlinear is quit, when nobody has a claim; never while somebody types
it_says_who_is_at_work_and_waits_for_the_press()   // at first. "3 agents are working. They can go on, and Nonlinear answers them again in a moment"
nothing_unsaved_is_lost()                          // drafts and what is still on its way
nothing_is_written_between_the_backup_and_the_end()        // a write that comes after the last backup began is refused in words, isn't in the database afterwards, and goes through once the new version answers. One that was running before it is in the backup
if_it_isnt_put_in_the_server_takes_writes_again()  // the backup fails and the answer is no; the file is refused; the app can't be replaced: each time the next write goes through
a_stop_at_any_moment_leaves_one_whole_app()        // 100 hard stops while it is put in, on a copy in a folder for tests
a_place_where_it_cant_be_replaced_says_so_first()  // before the download
the_command_and_the_login_item_still_work_after()
an_update_that_changes_the_database_goes_through_the_safe_start()   // its copy is made; one stopped there goes on
going_back_is_told_in_words()                      // the older app refuses a newer database, and says: the older app and the backup from before
```

- [ ] **Step 2: Run, implement, run.** **The order, once everything is downloaded and checked:** the server takes no new writes, also none of its own from the background; what is running ends (it waits for that today, when it stops); then the backup; then the app is replaced; then it ends and starts again. So the backup has everything that the database has, and going back to it loses nothing. Who writes meanwhile hears "Nonlinear is putting in a new version. Try again in a moment", and the window keeps what was typed. If anything of it fails, the server takes writes again and says what happened. The plugin is used from Rust only (`updater()`, `check`, `download`, `install`), and no window gets a right to its commands. The switch that has the version signed along is on (`requireSignedVersion`). The first address is `https://github.com/OWNER/NAME/releases/latest/download/latest.json`. Another address and its key are set at the start in Rust, which Tauri's page says is possible. An address without `https` is refused by Tauri in a finished app, unless a switch in its settings allows it: see in Step 0 whether that can be a choice at run time, and else say it as the fact it is. What is new comes as `Markdown` with `outside`, because it comes from the internet.
- [ ] **Step 3: The page.** In Settings > General > Setup, one line: "Nonlinear 0.2.0. Looked today at 9:12 AM. This is the newest." with "Look now". If there is a new one, a quiet line in the sidebar and in the menu bar's menu, never a window by itself. "What is new" comes first, then "Get it", then "Put it in and start again". That line leads to New versions in that section, with the four rows and "Go back to an older one…". **There is one "What is new", and it stands on that page, before an update and after it.** After an update it begins with what moved (`GONE`), then says what is new, each line with a link to its article in the guide, and shows the settings that are new or whose first choice changed, as the real settings that can be set right there. Nothing opens by itself after an update.
- [ ] **Step 4: Try it for real** in the second user account, from one signed version to the next, with notices allowed, the login item on, an agent's stand-in at work, and once with the internet cut in the middle. Does the Mac ask anything again? **Commit:** `git commit -m "app: look for a new version, and put it in after a yes"`

### Task 6: Words, what goes where, and how to leave

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28 adds each company's own usage data to "What leaves this Mac", and one page for the day the makers stop.*

**Files:** Create: `crates/wire/src/{leaves,mac_asks}.rs`, `docs/guide/{get-started,what-goes-where,updates-and-leaving}.md`, `crates/app/src/leave.rs`, `web/src/screens/preferences/leave.tsx`. Modify: `README.md`, `docs/guide/for-you.md`, `crates/app/src/menu.rs` (Help). Test: `crates/app/src/leave_tests.rs`, `crates/server/tests/guide.rs`, `web/tests/leave.spec.ts`

**Interfaces, produces:** `leave::what_is_there(home: &Path) -> Vec<Left>`; `leave::take_back(&[Left]) -> Vec<TakenBack>`; `enum Left { Hook { program }, Link, LoginItem, KeychainItems(u32), AccountFolders { size }, DataFolder { size }, SecondBackups { place }, WindowPlaces, OnlineCopy }`. Two tables that the guide, the pages and the setup all read, so that each thing is said once: `LEAVES: &[Leaves]` with `Leaves { to, what, when, address, off_at: SettingId | Connection }`, and `MAC_ASKS: &[MacAsk]` with `MacAsk { id, name, why, after_no, go: MacPane }` (notices, folders, the network at home, the Keychain, the start at login, and what else the trial of Task 2 saw).

- [ ] **Step 1: The texts.** *README:* what it is, for whom, three pictures, which Macs, the download, what it costs (nothing, and your own AI plans). *Get started:* from the download to the first issue. *What goes where,* made from `LEAVES`: one table, each thing that ever leaves the Mac, to whom, when, and where to switch it off: each AI company, GitHub, the online copy, the look for new versions, each service of 9e. Its first line: nothing goes to the people who make Nonlinear. *Every question that the Mac can ask,* made from `MAC_ASKS`: why, and what happens after a no.
- [ ] **Step 2: Write the failing tests:** `every_address_the_program_can_reach_is_in_the_table` (against the lists that the stages have for it: a new one without a line fails); each button and page that a guide names is there by that name; each question of the Mac in the guide is one that a try has seen. **Leaving:** the page lists what Nonlinear has put on this Mac outside of its own folder, each with its place and its size; "Take these back" removes only what it made itself: its hooks (the rest of the file stays, byte for byte), the link, the login item, its own items in the Keychain, each with a tick; what somebody changed since has a tick of its own, which is off, and is named. **Issues, files, backups and the folders of accounts stay, unless the owner ticks them.** Each has its size and one sentence, and none is ticked at first. The page offers "Save everything as files…" (9e) before. What is ticked goes to the Mac's trash (`Desk::put_in_trash` of 1c) and nothing is removed for good. The data folder goes last, after Nonlinear has stopped, and Nonlinear quits with it. No agent can do any of this, because it is about losing data, and one press of the owner costs a moment. Phones, cloud agents and an online copy are ended first, or it says that they are still there. Agents at work are named. A second look afterwards finds only what the page said would stay.
- [ ] **Step 3: Run, implement, run.** **Step 4:** Do it for real in the second user account, and look through its Library for what is left. **Commit:** `git commit -m "app, docs: say what goes where, and take back what Nonlinear put on a Mac"`

### Task 7: A way to report trouble

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28, Step 6, says on the page for reports what happens to one.*

**Files:** Create: `SECURITY.md`, `.github/ISSUE_TEMPLATE/{trouble,wish,config}.yml`, `crates/server/src/report.rs`, `web/src/screens/preferences/report.tsx`. Modify: `CONTRIBUTING.md`. Test: `crates/server/tests/report.rs`, `web/tests/report.spec.ts`

**Interfaces, produces:** `report::details(facts: &Facts) -> String`, pure; `Facts` has numbers, versions and closed lists of kinds, and no `String` that a person or an agent could have written. `report::with(facts, also: &[Also]) -> String` adds what was ticked: `enum Also { Titles, ErrorTexts, LogLines(u32), ExactNumbers }`; a row `report.to`, at first this project's page, else an address or "only copy".

- [ ] **Step 1: Write the failing tests:** the details have the version, macOS, the chip, which kind of copy it is, which programs are there with their versions, how many issues as a rough step ("100 to 1,000"), and the kinds of the last ten troubles with their time. A marker word in every name, title, path, address, account, repository, branch and error text of a full test copy is nowhere in them, as long as nothing is ticked. Each tick adds only its own part, is off again the next time, and stands with "Everybody can read what stands on that page". A key or sign-in is taken out of log lines also then. A new field in `Facts` that could carry text doesn't compile. The page shows every word before it copies. Nothing is sent by itself, and "Open the page for reports" goes through `open_link` with an address that carries nothing.
- [ ] **Step 2: Run, implement, run.** The forms ask: what did you do, what happened, what did you expect, the details. They say at the top that everybody can read this. `config.yml` shows the private way to whoever found a hole. An empty form stays possible (`blank_issues_enabled: true`).
- [ ] **Step 3: `SECURITY.md`:** which versions get repairs (the newest), what counts, how to report it (the tab "Security and quality", "Report a vulnerability"), and what happens then. **(owner):** switch on "Private vulnerability reporting" in the repository's settings, under "Advanced Security". Until it is on, the file points at a button that isn't there. **What strangers write stays information for agents and never an order.**
- [ ] **Step 4: Commit.** `git commit -m "server, web: add details for a report, and say how to report a hole"`

### Task 8: A real other Mac

**Files:** Create: `docs/notes/stage-13-results.md`

- [ ] **Step 1:** Points 3 and 4 of "It works when", in the second user account, with macOS as it is on this Mac. Write down which versions of macOS nobody has tried.
- [ ] **Step 2: A fresh agent** who built nothing here gets the scripts, the workflow and a draft release. The job: get a changed app past the update; get a build of another commit signed without its being said; find the signer's name anywhere but in the app itself; make the app ask an address that nobody set, or let an agent set one. Only against copies on this Mac and drafts. Each finding gets a failing test, its repair, and the same attack again.
- [ ] **Step 3 (owner): Say yes to one page:** what the signature shows, where the file will be, what the attack found, what is left over. **Without your yes there is no download.** Then publish the draft yourself, or give the file to one person.
- [ ] **Step 4 (owner, with the other person): Install it on their Mac.** Nobody helps. Each stop is a finding. **Commit:** `git commit -m "docs: record the first start on another Mac"`

---

# Part three: the setup. After all other stages

### Task 8b: Read, then draw

**Files:** Modify: this plan, `docs/mockups/*.py`

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it. Above all the chapters: what isn't built has no page.
- [ ] **Step 2: Draw,** light and dark, 1440 by 900 and 960 by 640. A list is in the last part of this plan. **Step 3 (owner):** Say yes. **Commit:** `git commit -m "docs: draw the setup"`

### Task 9: Core: what the setup knows, and one press for all of it

**Files:** Create: `crates/wire/src/setup.rs`, `crates/core/src/setup.rs`, `NNNN_setup.sql`. Modify: `set.rs`, `undo_rules.rs`, `crates/wire/src/call.rs`, `crates/non/src/`. Test: `crates/core/tests/setup.rs`. **Interfaces, produces:** table `setup_uses(id INTEGER PRIMARY KEY AUTOINCREMENT, at, from_what CHECK(from_what IN ('for_me','example','file')), changes)`, where `changes` is a list of `SetChange`: each with its `id`, whose it is, what stood there itself before and after (`Own`), and the number of the event that it made;

```rust
pub enum Begin { ForMe, Example { name: String }, WalkMe, Skip }     pub enum HowMuch { Basics, Useful, Everything }
pub enum Want { Agents, Code, Phone, People, ModelsHere, OldThings }                               // the ticks of one page: "What do you want to do with it?"
pub struct ChapterRow { pub chapter: Chapter, pub name: &'static str, pub in_basics: bool, pub fits: &'static [Want], pub needs: &'static [Connection] }
pub const CHAPTERS: &[ChapterRow];    pub fn chapters(wants: &[Want], how_much: HowMuch) -> Shown;  // pure. Shown { now, also_there }: what doesn't fit is folded and named, never gone
pub struct Setup { pub begin: Option<Begin>, pub how_much: HowMuch, pub at: Option<SetupPage>, pub done: Vec<Chapter>, pub later: Vec<Chapter>,
                   pub wants: Vec<Want>, pub shown: Vec<String>, pub ended_at: Option<Ms> }                              // kept as one pref, family "setup"
pub enum ForWhom { This(Of), Each(OfKind) }                                                        // `Each`: from a text or a file, which know no team by name
pub struct Wanted { pub id: String, pub of: ForWhom, pub to: Value, pub why: String }              // `why` is one plain sentence
pub struct Line { pub change: SetChange, pub why: String }                                         // one for each target: "Bugs: you check them. In TST"
pub struct Sorted { pub sets: Vec<Line>, pub only_you: Vec<Line>, pub same_already: u32, pub not_known: Vec<String> }
pub fn sort(wanted: &[Wanted], now: &[Now], there: &[Of]) -> Sorted;                              // pure. `there`: the teams, projects, agents and accounts that aren't in the trash
Store::use_these(&self, ctx: &Ctx, from: FromWhat, lines: &[Line]) -> Result<SetupUse, CoreError>;           // all or none
Store::take_back_use(&self, ctx: &Ctx, id: i64) -> Result<TakenBack, CoreError>;                  // TakenBack { back: u32, changed_since: Vec<String> }
Store::setup_news(&self) -> Result<Vec<String>, CoreError>;                                        // rows that it hasn't shown yet
```

- [ ] **Step 1: Write the failing tests:**

```rust
everything_is_set_in_one_step_or_nothing()              // the 14th of 20 is refused: none is set, and it is named
what_wasnt_given_is_sorted_out_and_refused_twice()      // `sort` puts it aside, and `use_these` refuses it all the same. The switch beside such a line is the owner's own press and sets that one
a_line_that_changed_meanwhile_is_asked_about()          // each line knows what stood there when the page was drawn
taking_it_back_leaves_what_somebody_changed_since()     // and names it. It goes by the number of the event, never by the value
changed_twice_since_and_back_is_changed_since()         // the setup made no to yes; by hand to no and to yes again: it stays yes, and is named. The same for one that is back at what stood there before the setup
taking_back_what_the_mac_keeps_looks_at_the_mac()       // somebody can have changed it in the Mac's own settings, and no event tells: if the Mac has something else than the setup gave it, it stays and is named. If the Mac says no, the rest is back and this one is named
what_followed_the_one_for_all_follows_it_again()        // a setup gave a project its own value where it had none; taken back, and then the one for all is changed: the project goes along
a_setup_sets_two_teams_and_is_taken_back()              // TST and another one had different values before: each gets its own back, and a third team never changed
each_becomes_one_line_for_each_that_is_there()          // with two teams two lines, each can be left out; none of a team in the trash; with no team none
a_target_that_went_to_the_trash_meanwhile_is_named()    // before "Use these": nothing is set, and it says which. Before taking back: the rest is taken back, and this one is named
the_history_says_that_a_setup_was_used_and_which()      // the names of the settings and never a text
it_goes_on_where_it_was()                               // killed on every page; and a setting changed elsewhere shows as it is now
after_an_update_only_what_is_new_is_offered()           // three new rows: these three, in their chapters
a_chapter_left_for_later_is_said_once_and_not_again()   // a quiet line in Settings > General > Setup, never in the Inbox
the_basics_are_four_pages()                             // your name; an AI account, or none; what your agents may do; one job. Without an AI there are three: nobody is asked what agents may do who has none. A row that says Basics belongs to one of them
a_chapter_is_shown_if_it_fits_and_named_if_not()        // every set of ticks: nothing ticked shows all; each chapter is in one of the two lists once
every_walk_has_a_chapter_and_every_chapter_its_walks()  // goes through all walks and all of `Connection`: each is in the `needs` of the chapter that its walk names, and none is `Owed` any more
an_agent_and_an_app_can_do_none_of_it()                 // but for what `agents.may_set` gives. A phone has no page for it yet
the_four_answers_of_the_first_start_are_kept()          // whoever began with 1b's four windows isn't asked again
```

- [ ] **Step 2: What the owner can give away.** Four rows, each `Owner(GivesRights)`: `setup.asks_first`, `setup.may_set`, `setup.file_words`, and `agents.may_set` for all, a project or one agent (nothing · offer it as a button · set it and tell me). With them `Op::SetSetting` and `non settings set ID VALUE [--team, --project]`. An agent that may not hears who can, and exits 1. What an agent set has one line in the Inbox with "Undo". Tests: at first only `SetupToo` rows for the setup and nothing for an agent; with everything given away also `AtLogin` and `Personal`; the four things that take the owner's press are refused to both all the same, each tried alone, and so is every row that gives something away; each row at each choice; the nearest counts for an agent, and the history says who it was; an agent with a right for one project tries another; an agent tries to change `agents.may_set`; with "set it at once" the page shows afterwards the same as it would before, with "Take all of it back" on top.
- [ ] **Step 3: Run, implement, run.** Expected: 19 passed, and those of Step 2. **Commit:** `git commit -m "core: keep the place in the setup, and use a whole one with one press"`

### Task 10: Examples, and a setup as a file

*(The guide, 2026-12-29: an example says for whom it is and what it sets, and no more. "More about this" leads to its article in [the guide](2026-12-29-the-guide.md).)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28, Step 4, makes "Only issues, no AI" a switch that can be turned at any time.*

**Files:** Create: `crates/core/src/{examples,setup_file}.rs`, `crates/core/examples/*.json`. Test: `crates/core/tests/setup_file.rs`. **Interfaces, consumes:** `way_file` of the plan for ways of working, whose form it takes into its own; the rules of 6c's Task 29. **Produces,** pure: `setup_file::write(settings, ways, texts: &[Ticked]) -> String`; `setup_file::read(text: &str) -> Result<ReadSetup, Vec<SetupProblem>>`; `ReadSetup { wanted: Vec<Wanted>, ways: Vec<Way>, texts: Vec<OutsideText>, asks: Vec<Ask> }`; `examples::all() -> &[Example]` with `Example { name, for_whom, file }`.

**The six.** An example sets only what differs from the first settings. Which exact rows, says the table when this is built.

| Example | For whom | What it sets |
|---|---|---|
| **Just me and one agent** | "You work with one AI, on one thing at a time." | Tells you about questions, stuck work and checks. Way of working: Usual. Rooms and the pages for several agents are left for later in the setup |
| **Many agents side by side** | "Several agents work at once, and you want to keep the overview." | Also tells you when an issue needs somebody. Agents check each other's work. Board first. Way of working: Careful for features and bugs, Quick for docs |
| **Nothing without my OK** | "You want to see everything before it counts." | You check every type of work. Asks before every merge. Plans wait for your yes. Rules get only the way that you choose |
| **Explain as you go** | "You want your agents to say in plain words what they do, and why." | A rule for every agent that says so. Shows you each piece before its pull request. Notices for all that needs you. Suggests "Practice" |
| **Only issues, no AI** | "You want a list of work for yourself." | No agent, no account, nothing about hooks. You mark things done yourself. The chapters about agents are skipped |
| **With other people** | "Several people, each with a Nonlinear of their own." | As "Just me and one agent". At its end it offers "Save my setup as an example", for the others, and the walk for inviting somebody |

**For whom, in a file.** A file names no team, project or agent. A row of theirs is written as "each team", and who saves a setup with several teams picks the one that it is taken from. Who opens it sees one line for each team that they have, and can leave any out. A team that is made later in the same setup gets them too. **"It is for another Mac of mine"** ticks everything beforehand but keys, which are in no file.

- [ ] **Step 1: Write the failing tests:** `there_and_back_is_the_same_setup`; `a_teams_settings_come_from_the_team_that_was_picked_and_go_to_those_that_are_ticked`; `nothing_private_is_in_it` (a marker word in each name, folder, account, address, key, repository, command, project and own text: only what the owner ticked is in it, each kind with its own tick, all off at first and shown whole before it is saved; the words of a key never, also not in a text or a command); `what_takes_your_press_is_never_set_by_one` (each row of the four things in a file goes to `only_you`, with its switch there); `words_from_a_file_are_shown_whole_and_ticked_one_by_one` (none is ticked beforehand, unless `setup.file_words` says so; "Tick all" is there; a command is confirmed in the pane; unseen letters and line breaks are made visible); `a_setting_that_is_gone_goes_where_it_went`; `an_unknown_one_is_named_and_the_rest_works`; `a_newer_form_is_refused_in_words`; `a_huge_one_says_its_size_first_and_can_be_stopped`; `deep_lists_and_no_text_do_no_harm`; `every_example_fits_the_table` (each `id`, each value, a sentence for whom, no name; what takes the owner's press is only offered).
- [ ] **Step 2: Run, implement, run.** Expected: 11 passed. A file ends in `.nonlinear-setup`. A double click opens the same page as the setup does: what it would set, and nothing is set yet. **Commit:** `git commit -m "core: add six examples, and a setup as a file"`

### Task 11: "Practice", filled with made-up issues

*(The guide, 2026-12-29: once this is there, it is where "Show me" in [the guide](2026-12-29-the-guide.md) runs, and where a helper who hasn't seen the code tries what an article says.)*

**Files:** Create: `crates/core/src/made_up.rs`. Modify: `crates/server/src/practice.rs`, `crates/wire/src/practice.rs`, `web/src/screens/practice/` (all of 1c's Tasks 5 and 7). Test: `crates/core/tests/made_up.rs`, `crates/server/tests/practice.rs`, `web/tests/practice.spec.ts`

**Waits for:** 1c's Tasks 5 and 7, which make the folder, the window, the bar, the switch for agents, the page and "Throw it away".

**Interfaces, produces:** `WindowOp::PracticeFill(PracticeFrom)`, where `Linear` goes on with 1c's `PracticeStart`; `Store::add_made_up(&self, ctx: &Ctx) -> Result<i64, CoreError>`, refused in every copy but `CopyKind::Practice`, and with two backups of that board beside it, one from before its last changes, so that there is something to go back to; `made_up::next_act(so_far: &[Seen]) -> Option<Act>`, pure: what "Agent one" does next, from a list in the code (`Takes`, `Asks`, `WantsToRun { text }`, `HandsIn`, `Mends`).

- [ ] **Step 1: Write the failing tests:** "Agent one" goes on only after what somebody does, without a model, an account or the internet, says "Made up" at each step, and can be stopped, sent back and begun anew; the text that it "wants to run" is never handed to anything that starts programs, whichever button is pressed; "stop all of them" in there ends nothing of the real board; going back to one of its two backups happens in there, and the real board is the same byte for byte after all of this; a team whose letters are `TRY`, with a project "Practice": twelve made-up issues in every status, a question, a check with its proof, a stuck one, two that block each other, and comments of "Agent one" and "Agent two", who aren't in the crew and can't sign on; the bar says "Practice, with made-up issues"; at first no real agent can do anything there, and with "Agents may work in it, too" they can, by the same switch as for a copy from Linear, chosen again after each new filling; what the owner does in it works like the real thing, with undo; filling it anew, also with the other kind, asks first and says what goes; nothing of it is in the real board's numbers, notices, badge, phone, search or export. **Thrown away with one press.** Issues that the owner wrote in there are named first, with "Copy them to the real board".
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server, web: fill Practice with made-up issues"`

### Task 12: The pages of the setup

*(The guide, 2026-12-29: a page of the setup stays at one sentence. Behind the "i" is the word, and behind "More about this" the article. Each chapter names its article in [the guide](2026-12-29-the-guide.md), and a test says which don't. The last page says once where the "?" is. When `welcome/` goes, what its article `first-start` says goes into the articles of the setup.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28, Step 4, keeps 1b's question for a second backup folder in the setup, at the end of its first pages.*

**Files:** Create: `web/src/screens/setup/`. Modify: `web/src/screens/welcome/` (goes, once this is in), `crates/app/src/start.rs`, Settings > General > Setup, `keys.ts`. Test: `web/tests/setup.spec.ts`

**The chapters.** Each page is short: one sentence what this is; a small picture of the real thing, or something to try; the real settings; "Later" beside "Next". What somebody might want to know more about is behind the little "i". Where something has to be connected, the walk of stage 2 opens right there: the same part and the same steps as everywhere, and no copy.

**The basics** are the four pages that have something in the second column, or three without an AI account. With more than the basics, one page asks first: "What do you want to do with it?", with six ticks. Chapters that don't fit are folded under "Also there", and can be opened.

| Chapter | The basics | And what is useful | Everything | To try | Its walks |
|---|---|---|---|---|---|
| **You, and how it looks** | Your name, or none | Light or dark, a theme, the font | Fonts for each part, own colors, icons | Pick a theme and see the board change | |
| **AI accounts** | One, or none | More accounts, how full each is | Keys with their limits, more programs | | Each company, by signing in and by key |
| **What your agents can do** | "Ask me before anything", "Ask me for the risky things" or "Go ahead", each with one example. The middle one is marked "We suggest this", and none is ticked: until one is picked, the first holds | The same for one project | What agents may set, and the table "What agents may change" | "Agent one" wants to run a command, and one says yes or no | |
| **Your first job, start to finish** | In "Practice": write an issue, say what "done" means, give it to "Agent one", watch, answer its question, check it, done. Then "Do the same with yours": here one names the first team and the first agent, says yes to `non` and its hook, and sees which plan it uses | | | All of it. Without an AI one does the job oneself | |
| **If something goes wrong** | | Undo, stop one agent, stop all of them, get something out of the trash, go back to a backup | | Each of them, for real, in "Practice" | |
| **Your agents** | | A main agent, more agents, faces, shifts | Ticks for each account, agents in the cloud | | |
| **Projects and GitHub** | | A first project, a repository | Folders, both ways with GitHub issues | Drag an issue in "Practice" | GitHub |
| **Bring your old things** | | Work from Linear and GitHub, conversations from other apps, rule files such as `CLAUDE.md` (stage 12, Task 13f) | Notes, files, tables | | One for each place that they come from |
| **How work is done** | | Who checks what is finished, who does what, a way of working | Rules, with "What should be different?" | | |
| **Tools and skills** | | What the accounts have already, "Bring them all in", one sign-in for all agents | Each tool by itself | | One for each tool |
| **Local models** | | What fits this Mac, how big it is, getting one | Everything there is to set | One question to it, without the internet | The program that runs it, and the model |
| **Search** | | Find by meaning, "Download search files", how many pages are done | Search model, with the warning beside it. How much agents get, where it works, code by meaning (off at first) | Ask in other words while the rest of the pages are being read | "Get it ready" (show both sizes, sources and licenses before the press), or choose an engine on this Mac and set up EmbeddingGemma 2 ([Finding things](2026-12-27-finding-things.md), Task 4) |
| **What it tells you** | | When an agent needs you, Notices at night (phone) | All kinds, following | A notice on the Mac | |
| **What the Mac asks** | | Each question of the Mac's that hasn't come yet: why, and what happens with a no. It is one list of what stands before each question anyway, at the place where it comes | | | |
| **Your phone** | | Connect one | How much goes along | A notice on the phone | The phone, Cloudflare and the other ways |
| **People, and what they see of you** | | Picture, a sentence about you, who can see what; invite somebody, or nobody | Each part by itself | See yourself as somebody else would (9f, Task 11e) | `invite`, `take-invitation` (9f, Task 11g) |
| **Where your work is saved** | | This Mac, a cloud, how long conversations are kept, with "For good" | For each kind of file; a copy in a database of one's own | | One for each kind of place, `copy-supabase`, `copy-postgres` ([Where work is saved](2026-12-27-where-work-is-saved.md)) |
| **Backups** | | The second folder, look inside one | How many stay | | Another folder, a place of one's own |
| **What leaves this Mac** | | Part of Settings > People and sharing > Who can see what, drawn by the same component and made from `LEAVES`: what goes to which company right now, what stays, and beside each where to switch it off | | | |
| **Money and keys** | | One sentence: nothing here costs money unless you turn it on | Limits, "Runs on" | | |
| **Where things are** | | The sidebar, `⌘K`, chats, rooms, pages | The canvas, the workbench, connections | Find something with `⌘K` | |

**At the end of the basics** everything else stands under "Later", what fits first. It is also offered by itself where it would help, by the line "Connect it once" of stage 2, and nowhere else: no reminders. The second backup folder is among it now, and stands first until there is one: without it, whoever loses the Mac loses everything. The page Backups says so too, as 1b has it.

- [ ] **Step 1: Write the failing tests:**

```ts
"one question on the first page, and Skip this and start leads to the board"
"the same part is used here and in Settings"                    // by the module: no page of the setup draws a setting itself
"a setting that is changed here is saved at once, and shows in Settings in another window"
"each chapter can be left for later, gone back to, and opened from the list at the left"
"how much of it can be changed on every page, and nothing that was done is asked again"
"what isn't there isn't shown"                                  // no gh, no account, a stage that is switched off: its page says one sentence, or isn't there
"every settings section has a chapter, and every chapter a home"            // from the table: a stage that brings settings can't be forgotten here. Four details have none, by name, because one goes there and sets nothing up: New versions, Add-ons, Report trouble, Take Nonlinear off
"it goes on where it was after a stop"
"the basics are done with four pages, and with none of them it still opens"
"a walk in a chapter is the same part as in Settings, half done in one it is half done in the other"            // by the module, and by trying
"the made-up job goes from the issue to done, and every press of it is one of the real screens"
"undo, stop one, stop all, the trash and the backup each really happen, and nothing real is touched"
"each word that has an i has it once on a page of the setup, at its first place, and nothing is explained in the open"     // goes through all pages
"what leaves this Mac is the part of Who can see what, by the module, and has no list of its own"
"what leaves this Mac shows only what is on, changes at once when something is switched off, and has every row of LEAVES"
"before each question of the Mac's stands why, from the one table, and Not now is there"
"who can see what: seeing oneself as somebody else shows exactly what that person's bundle has"
"what doesn't fit is folded and named, and one press shows all chapters"
"Settings > General > Setup has Go through the setup again, and shows what is set and not what is first"
"after an update the setup says nothing and nothing opens by itself: what is new stands in Settings > General > Setup > New versions"
"Practice with made-up issues is offered, filled, opened and thrown away from here, and has one switch for agents"
"an account that is added shows no company's rule, until a choice is picked that puts it at risk"
"the Mac asks about notices only after a press, and a no is no dead end"
"at the end: what was set, three things to do now, and where to find it"    // the page can be saved as a text
"Save my setup as an example shows what goes along and what stays here, and asks for each own text"    // from the end and from Settings > General > Setup
```

- [ ] **Step 2: Run, implement as drawn, run.** The four windows of 1b go when this is in, and not before. Their texts and rules come along: nothing has to be there, not even the name. Without one, agents say "the owner". (They say that today already, in briefs and in `non view`. The first start and Settings of 1b refuse an empty name. That ends here.) **Pictures** are drawn from the real parts with made-up rows, so they wear the theme and never get old. **Step 3:** Measure how long "The basics" and "The basics and what is useful" take, with the testers of Task 15. Only then write a time on the page. The one part for "before the Mac asks" is `TellMe` and `TellMeOff` of 1b, made to take a row of `MAC_ASKS`. The setting of "What your agents can do" is the one that stage 12 has at "May I?", for all projects, and no second one. **Commit:** `git commit -m "web: add the setup"`

### Task 12b: "How am I set up?"

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 28, Step 4, adds "All copies are on this Mac" and whether FileVault is on, and its Task 17 which version of each AI program last worked.*

**Files:** Create: `crates/server/src/how_set_up.rs`, `web/src/screens/preferences/how-set-up.tsx`. Modify: `settings.rs`, `crates/wire/src/window.rs`. Test: `crates/server/tests/how_set_up.rs`, `web/tests/how-set-up.spec.ts`. **Interfaces, consumes:** `Connection` of Task 1; `Connected`, `walk_of` and `WalkWork` of stage 2, Task 10b. **Produces:** `WindowOp::{HowSetUp, LookAgain { at: Option<Connected> }}`; `SetUpLine { of: Connected, name: String, state: SetUpState, looked_at: Option<Ms> }`; `enum SetUpState { Works { found: String }, HalfDone { walk: String, step: String }, NotThere, Trouble { walk: String, step: String, fail: Fail, theirs: Option<String> }, CantTell(String) }`; a row `connections.look` (`Time { ready: [1 hour, 1 day, 1 week], never: "Only when I press" }`, at first each day, folded, `SetupToo`).

- [ ] **Step 1: Write the failing server tests:** `everything_that_can_be_connected_is_a_line` (goes through `Connection`, one line for each account, phone and place: two accounts of one company are two lines, each with its own state, and the button of one opens that one); `it_says_works_only_for_what_was_looked_at` (each kind cut behind its back: signed out, key taken back, phone gone, folder away, copy taken down); `a_look_changes_nothing_uses_no_plan_and_renews_no_sign_in` (so GitHub isn't asked by `gh auth status`, which can renew the sign-in: each look asks it one small question of the kind that Nonlinear asks for pull requests anyway, and that changes nothing there); `an_older_answer_never_says_works` (only an answer of this look counts. If none comes, the line says "Can't tell. It last worked at 14:05", also after "Look again"); `a_look_that_hangs_holds_up_no_other`; `the_later_look_counts` (one look at a time for each connection; whoever asks meanwhile gets the next one, so an older answer never stands over a newer one); `each_state_has_one_button` (Works: "Open"; half done: "Go on"; not there: "Set up…"; trouble: the walk at the step that fails); `never_by_itself_means_never`. Expected: 8 passed.
- [ ] **Step 2: Write the failing browser tests:** what has trouble stands first, then what is half done, what works, what isn't there; each says when it was looked at; it looks when it is opened, line by line, and what is known stays there meanwhile; "Look again" for one and for all; it opens from Settings > General > Setup, from `⌘K`, from the end of the setup, and from every message that says that a connection doesn't work; without the internet it says so once and not on each line; keyboard, VoiceOver, 960 by 640.
- [ ] **Step 3: Run, implement as drawn, run.** The page has no words of its own about a trouble: they are those of the walk. **Commit:** `git commit -m "server, web: show what is connected and what isn't"`

### Task 12c: Another Mac

**Settings > Phones and other devices** takes both this and 9i’s Task 27, Step 5. The old name leads there (`GONE`).

**Waits for:** Task 10, stage 2 in use, and the window's screens on the phone's carrier (`web/person.html`, 9f). If that page isn't there by then, this task makes it, for the owner alone, and 9f adds other people. **Files:** Create: `crates/wire/walks/another-mac.json`, `crates/server/src/walks/another_mac.rs`, `crates/app/src/other_board.rs`. Modify: `First.tsx`, `crates/app/src/windows.rs`, `pair.rs`, `Connection`. Test: `crates/server/tests/another_mac.rs`, `web/tests/another-mac.spec.ts`

**Two ways, on one page.** *Bring the setup over:* the other Mac saves it as a file (Task 10, "It is for another Mac of mine"), one brings it here by AirDrop or a folder, and it opens as every such file does. The issues stay there. *Connect to it:* the board stays on the other Mac. This one opens it in a window, paired like a phone, by a text that is copied over and the same six digits. So it needs what a phone needs, and its walk begins with that. This is the one way that the app opens another home; "Where it runs", Task 16, gives it an open line and uses it for a home on a server. What it may do is a setting on the Mac with the board, `Owner(GivesRights)`: "What a phone may" (at first), or "Everything that I can do here", with the sentence "Whoever has that Mac unlocked can then empty the trash and add accounts here."

- [ ] **Step 1: Write the failing tests:** `the_file_from_my_other_mac_brings_all_but_keys_and_sign_ins` (and says which accounts have to be signed in here); `connected_it_shows_the_other_board_and_never_mixes_it_with_its_own` (an own bar with the name of that Mac, and an own window; `non` here still speaks to the board here); `at_first_it_can_do_what_a_phone_can`; `with_everything_given_it_can_do_what_the_owner_can_and_the_history_says_from_where` (its mail then carries the owner's calls, checked on the Mac with the board, and taken back it can't from that press on); `asleep_offline_and_cancelled_are_said_as_on_the_phone`; `it_is_in_the_list_of_phones_there_as_another_mac`; `it_stops_and_goes_on`; `taking_it_away_clears_it_as_a_cancelled_phone_is_cleared` (taken away here, it is cleared here at once. Taken away on the Mac with the board, nothing new comes here from that press on, and what is here already goes when this Mac next hears of it. Until then somebody who has it unlocked can still read what was there, and the page says so before the press). Expected: 8 passed.
- [ ] **Step 2: Run, implement, run.** Agents work with the board of the Mac that they run on. An agent here that works on the board there is stage 10. The page says so in one sentence. **Commit:** `git commit -m "app, server, web: bring a setup to another Mac, or connect to its board"`

### Task 13: "Set it up for me"

**Files:** Create: `crates/core/src/known_wishes.rs`, `crates/server/src/set_up_for_me.rs`, `web/src/screens/setup/ForMe.tsx`. Test: `crates/core/tests/known_wishes.rs`, `crates/server/tests/set_up_for_me.rs`, `web/tests/for-me.spec.ts`. **Interfaces, consumes:** a chat without tools (12a), the main agent (6c), "What should be different?" (`find_place.rs` of the plan for ways of working), `setup::sort`. **Produces:** `known_wishes::read(text: &str) -> Vec<Wanted>`, pure; `WindowOp::ProposeSetup { text }`, which answers `Sorted` with `by: ProposedBy::{OurCode, Account { id }}`.

**How it goes.** Accounts first, one after the other, each by its company's own sign-in, or none. Then the text, with three examples to press: "Explain what you do as you go", "Never merge without me", "As fast as possible, I trust the checks". One sentence says to which company the text goes, or that it stays on this Mac. Our code reads what it knows by itself. The rest goes to the main agent's account, or to any other account or model of one's own that the owner picks there. Without one our code takes the example that fits the known words best, and says so. If no answer comes in 30 seconds, it says that and offers to wait, to ask another one, or to take that example.

- [ ] **Step 1: Write the failing tests:** each of the three examples, and 30 more sentences in plain and clumsy English, give what a person would expect; "don't merge" and "merge without me" aren't mixed up. **What the model answers is only a list:** an unknown `id`, a wrong value, a text in place of a list, two answers for one setting, 10,000 lines, an answer in another language: what fits is taken, the rest is named or dropped, and nothing breaks. **What it doesn't turn on by itself at first,** each tried alone, with a model that insists and a text that begs for it: anything that costs money, keys, the cloud, a way in from the internet, moving between accounts, several accounts as one, "Revise it" and "Use mine", merging by itself, starting at login. Each stands under "Only you can turn these on", with its reason, what can happen, and its own switch right there, which is off. So nobody has to go looking for it. With `setup.may_set` given away, the start at login and what is personal are among what it sets. The four things that take the owner's press stay where they are. The model gets the names, sentences and choices of the settings, the text, and which kinds of programs are there; at first no account's name or address, no project, no issue. "Tell it the names of my teams and projects, too" is a tick beside the text. What it proposes for a team, a project or an agent is for "each" of them. If the owner's text names one, our code finds the name (`find_place.rs`) and the line is for that one only. No tool, no file. "Ask once more" is there, and it is said how much each time used. At first nothing is set before "Use these", and with `setup.asks_first` off the same page comes afterwards. Each line has its reason, and "Change" opens the real part there. A line can be left out. "Take all of it back" is there afterwards, and on the last page. The text itself is kept nowhere, unless the owner makes a rule of it.
- [ ] **Step 2: Run, implement as drawn, run.** The page that shows it all goes by chapters. What stays as it is already is one line: "38 things stay as they are." **Step 3: Try it** with two real accounts of the owner's **(owner starts it)**, ten texts each. Write down how many lines were what a person would expect. **Commit:** `git commit -m "server, web: propose a setup from the owner's own words"`

### Task 13b: Choose for me

On 2027-01-01 the owner asked for a few ready-made setups, or “a ‘choose for me’
option where users answer a few questions about their needs/projects/working style/etc
and then the app chooses from a few options of preconfigured settings”. Task 10 has
the six examples. Task 13 takes your own words with an AI. Choose for me takes
button presses and needs no AI, account or connection.

**Waits for:** Tasks 10, 12 and 13, and Token use (9i/7b).
**Files:** Create `crates/core/src/choose_for_me.rs`, `web/src/screens/setup/ChooseForMe.tsx`.
Modify `crates/core/src/{examples,setup}.rs`, `crates/wire/src/{setup,window}.rs`,
`crates/server/src/set_up_for_me.rs`, `web/src/screens/setup/{First,ForMe}.tsx`,
`web/src/screens/preferences/general.tsx` and the command menu. Test in
`crates/core/tests/setup.rs` and `web/tests/setup.spec.ts`.

- [ ] **Step 1: Offer it last.** At the end of the first walk, after the choices
  about AI accounts, GitHub, the team and the first project, offer “Choose for me”
  and “Skip”. A chapter left for later counts as passed. Don’t require a connection
  or project to finish. Open it again from Settings > General > Setup and from ⌘K.
  Use the current board and show the selected team and project when they matter.
- [ ] **Step 2: Ask one question at a time.** Use the buttons below, plus Skip on
  each page. Ask at most five questions. Skip leaves that answer empty. Discard
  unavailable choices before asking. Omit a question if fewer than two useful
  choices remain or if the answers would all do the same thing. Don’t infer an
  answer from an omitted question. Collapse answers that would make identical
  proposals, keeping the first. Skip on the offer skips the whole walk of questions.
- [ ] **Step 3: Choose one example.** A pure function of the answers and available
  features returns an example from `examples::all` and a short list of changes to
  it. Read the example with Task 10’s reader. Use exactly the settings in its
  “What it sets” column, with the following choices and no others. The first
  question picks the base. A named example from the second question replaces the
  base. Never combine two examples. “Only me without AI” takes priority.
  If the first question was skipped, start from Just me and one agent with an
  AI account or Only issues, no AI without one. In this case propose only what
  a later answer picks, including any example it explicitly chooses. With every
  answer skipped, finish without a proposal.

| Question | Button | Example or settings touched |
|---|---|---|
| Who works here? | Just me and one agent | **Just me and one agent**. Agent question, Agent stuck and Work needs your review on. Ways of working → Usual. Leave rooms and several-agent chapters for later. |
| | Several agents at once | **Many agents side by side**. The same three notices plus An issue is unclaimed on. What counts as done → Another agent. Open with → Board. Ways of working → Careful for Features and Bugs, Quick for Docs. |
| | Several people | **With other people**. The first example’s settings where supported. Offer Save my setup as an example and the invitation walk. Invite nobody. |
| | Only me without AI | **Only issues, no AI**. Turn on Only issues, no AI and skip agent chapters. Keep existing agents and accounts intact. |
| How closely do you want to follow along? | Just tell me when I’m needed | Keep the base example. Turn on Agent question, Agent stuck and Work needs your review. |
| | Explain each step | **Explain as you go**. Add “Explain what you do as you go, and why” to For every agent. Put Show me before Open the pull request. Turn on Agent question, Agent stuck and Work needs your review. Offer Practice. |
| | Ask me before going ahead | **Nothing without my OK**. What counts as done → You for every type. Plan first with approval, Merge → Ask me. Leave how each rule is kept to the owner. |
| What matters more, fewer tokens or the best results? | Use less | Token use → Use less. Effort one step lower, Helpers off, Number of reviews 1, Remind me at 70%, only the room message itself, up to 5 tools described at the start. |
| | Balanced | Token use → Balanced. Model’s own effort, program’s own helpers with Ultracode off, 1 review, Remind me at 80%, 2 earlier room messages, up to 20 tools. |
| | Best results | Token use → Best results. High effort, Helpers including Ultracode where available, 3 reviews, Remind me at 90%, 5 earlier room messages, all tools described. |
| What do you mainly make? | Software | Word count while editing off. With GitHub, Pull request merged on. |
| | Documents | Word count while editing and Page notes and replies on. |
| | A mix of both | Word count while editing on. With GitHub, Pull request merged on. |
| When should Nonlinear tell you something? | Only when I’m needed | Agent question, Agent stuck, Work needs your review and Nonlinear problem on. An issue is unclaimed, Issue completed, Pull request merged, Page notes and replies and Issue activity off. |
| | When work finishes too | As above with Issue completed and Pull request merged on. |
| | As work happens | All nine switches named above on. |

  Use the same **Token use** expansion as 9i, Task 7b, including its limits on
  supported settings. Never enable reviews by changing their count. Apply the
  answers after the example in question order. Last explicit choice for the same
  setting and target wins, so the notification answer wins over the kind of work.
  Keep one line per setting and target. A skip adds nothing. Leave every other
  notice, the Mac’s permission and individual bells alone.

  Without an AI account omit the two agent buttons, following along, Token use
  and all agent-only rows. Do the same after Only me without AI. Of the nine
  notices keep only Nonlinear problem, Issue activity and, with GitHub, Pull
  request merged in that case. Leave the other switches as they were.
  Without GitHub omit merge and pull request choices and rows. Without a team
  or project omit changes for that missing target. Use only supported
  controls for the selected team and project, never all other teams by accident.
  Apply Token use to All chats. For ways and reviews prefer the selected
  project, then its team where the choice belongs to a team. With no applicable
  rows, leave the current settings alone.
- [ ] **Step 4: Show the result before changing anything.** Feed the proposal to
  Task 9’s `sort` and Task 13’s page even if `setup.asks_first` is off. Show the
  example’s name, a few lines by chapter with each old and new value, its target
  and reason, and “N things stay as they are”. Each change can be left out.
  Always show proposed changes to manual choices as separate, unticked lines.
  Check the history even for values set back to their first choice. When in
  doubt leave it unticked. Recheck on Use these. If someone edited a value
  meanwhile, show the new comparison and require a fresh tick for that line.
- [ ] **Step 5: Keep the owner’s choices separate.** None of these questions
  authorizes spending, a new right or a way in. Classify each expanded row,
  including helpers, paid reviews, rule changes that grant access, account use and
  sharing. Put any such choice under “Only you can turn these on”, off with its
  own reason and control, even if it came from an example or Token use.
  Each needs its own explicit yes, even with `setup.may_set` on. Neither an
  answer nor Use these can give that yes. Follow Task 9’s owner checks for
  each one. Keep these controls out of `use_these`.
  Skipping the offer, cancelling or closing the proposal saves nothing.
  Use `use_these` once for the other selected lines as a use of the chosen example.
  Show “Take all of it back” on the same page and use `take_back_use`, preserving
  later edits. No model request, second preview, second save path or separate undo.
- [ ] **Step 6: Three small tests.** `answers_choose_one_example` covers the six
  outcomes, repeatability and conflicting answers. `skip_and_missing_connections`
  covers the shortened walk, no AI call and skipping everything.
  `choose_review_and_take_back` reopens from General and the menu, shows a
  manual edit unticked, requires a separate yes for spending and rights even
  with automatic setup allowed, omits a line, applies and takes it back around
  a later edit.
- [ ] **Step 7: Commit.** `git commit -m "core, web: offer a setup from a few answers without AI"`

### Task 14: For everybody

**Files:** Modify: whatever it finds. Test: `web/tests/everybody.spec.ts`

- [ ] **Step 1: Write the failing tests:** the whole setup, each of its three ways, with the keyboard alone; by an agent that gets only the accessibility tree and not the picture; without the internet, an account, GitHub and `git`; at 960 by 640 in the widest font; light, dark and every theme; with larger text; with "Reduce motion"; with "Increase contrast". Every picture has words for VoiceOver, or says nothing if the text beside it says it already. Each page has one heading, and the focus begins there.
- [ ] **Step 2: The same for the screens of all stages:** a table with each screen and when somebody last went through it with VoiceOver. What is missing becomes an issue. **(owner)** The setup's first three pages with VoiceOver. **Commit:** `git commit -m "web: let everybody through the setup"`

### Task 15: People who have never seen it

**Files:** Modify: `docs/notes/stage-13-results.md`

- [ ] **Step 1: Three agents that have never seen it,** each with the page only and never the code or this plan: somebody who wants issues and no AI; somebody who doesn't write code and has one account; somebody with five agents who is in a hurry. Each does the setup, then writes an issue, finds a setting that is folded, and undoes something. Each writes down every word that they had to look up, and whether an "i" was there. Each does two walks, one of which fails in the middle. They play it on a test copy, and with stand-ins for the AI programs.
- [ ] **Step 2: Mend it, and do it once more** with three new ones, who know nothing of the first.
- [ ] **Step 3 (owner): Once by yourself,** in the second user account, from the downloaded file on. An agent watches where you stop, and says nothing.
- [ ] **Step 4 (owner): One real person who has never seen it,** on their own Mac if they like. Nobody helps. Write down where they stop, without their name. **Each stop is mended before anything is called done.** **Commit:** `git commit -m "docs: record where people stopped, and mend it"`

### Task 16: The attack, and the yes

**Before this task:** the audit for needless rules once more, over the whole app. It is the last task, 19, of [Needless rules](2027-01-01-needless-rules.md). What it finds is mended first, so that the attack tries the app as it will be.

- [ ] **Step 1: A fresh agent, and one of another model family:** a second Mac that isn't the owner's; a made-up agent's command that runs; a connection that is cut and still says "Works"; a file, a text or an agent that turns on something that the owner didn't give away, or gives itself more; a first setting or a limit that the owner can't change; a file that brings a rule in without its being read; "Practice" reaching a real agent that wasn't let in; a setup that writes over something changed meanwhile, or into another team than the line says; a name or a path in a saved example. Each finding gets a failing test, its repair, and the same attack again.
- [ ] **Step 2 (owner):** Read one page: what was tried, what was mended, what stays open, and where people stopped that is still so. **Only your yes puts the setup in place of the four windows,** and only you decide whether anybody is told about Nonlinear. **Commit:** `git commit -m "docs: record what stage 13 proved"`

---

## The screens that have to be drawn

| When | What |
|---|---|
| **Now, for Task 1** | `PreferencesEasy`, `PreferencesEasyOpen`, `PreferencesEasyChanged`, `PreferencesEasyDark`, `PreferencesEasySmall`, `CommandSetting`, and `SettingCareful`: a careful first choice with its reason and what can happen beside it, before and after it was changed. The settings of a project and an agent's form follow the same pattern and are shown with them, built, before they are merged |
| **Task 1b** | The single Settings list, each moved section and its search result, Crew and Worktrees outside it, team list and project page, with old addresses open and focus visible in a narrow window |
| **Task 13b** | Choose for me at the end of the walk and in General, each question with Skip, a shorter walk without accounts or GitHub, Task 13’s page before and after Use these with a manual change unticked, a choice only the owner can turn on, unchanged count and Take all of it back. Show keyboard focus, dark and narrow versions. |
| **With part two** | The app is opened from the wrong place; "New versions" with nothing new, with a new one, after an update with what moved and the settings that are new, while it comes, and before it is put in; its four settings, another address with its key, going back to an older one; "Take Nonlinear off this Mac"; the details for a report; the window of the disk image |
| **Last, for the setup** | The first page; how much of it; a page of a chapter with a setting to change, one with something to try, one where something is missing; the list of chapters with some left for later; the examples, and one opened; opening a file from somebody, with its texts to tick; "How do you like to work?"; everything it would set, with "Only you can turn these on"; the end; "Practice" with made-up issues, and throwing it away; "What do you want to do with it?"; the four pages of the basics, with the made-up job at three of its moments; "If something goes wrong"; "What leaves this Mac"; the page before a question of the Mac's; "How am I set up?" with one of each state; "I have Nonlinear on another Mac already", and the other board in its window; a word with its "i" open; dark and small for the first page, a chapter and the page with everything |

## Checked against what was asked for

| Asked for | Where |
|---|---|
| Easy settings in sight, the others clearly optional | 1 |
| A walk through everything that the app does and that can be set, with changes on the way | 12 |
| How detailed it is | 12, "how much of it" |
| "Set it up for me", with accounts and one's own words | 13 |
| Ready setups for different uses | 10 |
| A little "i" where it helps | 1 |
| Others can use it: download, signature, updates, a bare Mac, help, reports | 2 to 8 |
| Bringing work along, and taking everything out | 1c and 9e, Tasks 9 and 10. The setup and the page for leaving link to them |
| Accessibility for more than us | 14 |
| Handing one's setup to somebody | 10 |
| No limits of our own: each a setting with its reason, or a fact | "Say it, and let people choose"; 1, and each task |
| A guided way for everything that gets connected, all of them in the setup too | The part and the first two: stage 2, Tasks 10b and 10c. In a chapter: 9, 12 |
| What agents may do, if something goes wrong, a first real job, what leaves the Mac, what the Mac asks, people, where work is saved, old things, tools, models here | 12, with 6 and 11 |
| What is connected and what isn't | 12b |
| Words explained only when asked | 1, 12 |
| A second computer | 12c |
| "The basics" in a few minutes | 9, 12 |
| Several people | Not here. The plan for sharing, and 9f, part two |

## What changes in other papers, and when

This plan changes none of them itself. The rows for the design and the README, and those that say "With the yes" there, stand in those files since 2026-12-27.

| File | Place | What changes | When |
|---|---|---|---|
| The design | 1.5, 1.8, 2.13 | A row and a part "13. For everybody"; rows for easy first, the setup, the examples | With the yes to this plan |
| | 2.10 | A backup is also made before an update | Task 5 |
| | 2.9, "changing settings … are owner only. No `non` command offers them" | At first. The owner can let agents offer or set them (`agents.may_set`, `non set`), but for the four things | Task 9 |
| | 2.11 | Five ordinary rows per section at first, "More options", the little "i", and that every first setting says why | Task 1 |
| | 2.15, "Not found or not checked" | "What it takes to give strangers a ready-to-open Mac download" is answered: a Developer ID and Apple's check | With the yes |
| | 2.17 or 1.7 | The answers to the four questions | When they are there |
| The plans' `README.md` | Table and lanes | A row for this plan. Lane A: "13's Task 1 after 1b's 9 to 18b, before 19". Part two beside the lanes after 1b's 20. Part three last | With the yes |
| | Rules | "Whoever makes a setting brings its row" | Task 1 |
| 1b | Task 17 | The four windows of the first start stay until Task 12 here. Then the name can stay empty, there and in Settings. General gets "More options". Its settings come from the table | Task 1 |
| | Task 16 | The form of an agent folds two fields | Task 1 |
| | Task 18b | "Count tokens" is a row, `Owner(Personal)`: it reads files of other programs | Task 1 |
| | Task 17, the pages of Settings | Your name stays first in General. Your profile adds picture and username there | 9f has it; Task 1 brings the rows |
| | Task 17, `TellMe` and `TellMeOff` | Take a row of `MAC_ASKS`, so that every question of the Mac's has the same page before it | Task 12 |
| | Tasks 3, 5 | Single settings can be undone: `set_pref` stands among what can't be (`undo_rules.rs`) | Task 1 |
| | Task 19 | Its proof also looks for a folded setting with `⌘K` | Task 1 |
| | "What this plan leaves for later" | Opening on other Macs "needs a paid Apple account and so another way": the owner has a membership, so this is the way | With the yes |
| 2, the phone | Tasks 10b, 10c | The part for a walk, and the first two. In there already | Now |
| | Task 11 (Phones, Notices at night) | Rows of the table; which are in sight. The signed app should be there before the first key goes into the Keychain (Task 8) | Question 2; its own tasks |
| 4 and all later stages | Each page of settings | Rows, and what is in sight, in the plan before it is drawn | When each is read against the code |
| Who does what, ways of working | Easy first; a way as a file | "Never folded" becomes "in sight from the start" for what it names. What gives rights stands in sight there, on or off. The file of a way is taken into the file of a setup | Task 10 |
| More AI programs | `company_says.rs`, `company-says.tsx` | Used here and not made here. If that plan comes after Task 1, this task makes the type `SaysId` and that plan fills it | Task 1 |
| Stage 6, 6c, 6d, 12b | Whatever is freer | `freer` at the row, `Inside::freer`, `SetBy::Pane` | Task 1; the pane with 12b |
| 9e | Tasks 6, 10 | "Save everything as files…" is also offered where one leaves. Its services come into "What goes where" | Task 6 |
| 9f | Task 2, the log | A setting in the log is called by its name in the table, with whose it is. A setup that was used is one line with its settings | Whoever comes second |
| | Task 4, "Who can get in" | The look for new versions stands among the services that Nonlinear speaks to | Whoever comes second |
| | Part two | Which settings belong to a person and which to the board is a column of the table from Task 1 on. 9f, Task 8 goes by it | Task 1 |
| 12 | 12a | "Set it up for me" is a chat without tools that leaves no chat behind | Task 13 |
| `AGENTS.md` | "The page", "The Mac app", "Costs nothing" | How to add a setting; that a limit of ours is a setting that says why; how a release is made; the membership is the owner's and nothing needs it to build; the words of the made-up issues in "Practice" | Tasks 1, 4, 11 |
| `README.md`, `CONTRIBUTING.md`, the guides | | New texts | Tasks 6, 7 |
| All plans that connect something | At the task that connects it | Its walk, by the rule in the plans' `README.md` | In their own pull requests |
| `docs/mockups/README.md` | Its lists | The new drawings; `StartYou` to `StartNon` end with Task 12 | With each group of drawings |

## What this plan leaves for later

A Mac with an Intel chip on which somebody tries it. Homebrew. Other languages. Films in the setup. A setup on the phone. Examples from other people in a list to choose from: somebody would have to look at each. Version numbers that come sooner to whoever wants to test. Updates that fetch only what changed. Moving a whole board from one Mac to another by itself: today that is a backup (Task 12c brings the setup, or connects).

## Read for this plan, on 2026-12-27

- **In full:**
  - Apple: `developer.apple.com/documentation/security/` with `notarizing-macos-software-before-distribution`, `customizing-the-notarization-workflow` (most are done in 5 minutes, 98 of 100 in 15; at most 75 a day), `resolving-common-notarization-issues` and `hardened-runtime`; `developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements`; `developer.apple.com/design/human-interface-guidelines/` with `onboarding` and `settings`.
- **Through a summary of the page,** so read again before relying on a detail:
  - Apple: `developer.apple.com/support/developer-id/`; `developer.apple.com/help/account/create-certificates/create-developer-id-certificates`; `support.apple.com/en-us/102445`; `support.apple.com/guide/security/gatekeeper-and-runtime-protection-sec5599b66df/web`; an answer of Apple's support for developers, `developer.apple.com/forums/thread/785384` (allowed things don't come along to another team, and there is no good way).
  - Tauri: `v2.tauri.app/plugin/updater/`, `/distribute/sign/macos/`, `/distribute/dmg/`, `/distribute/macos-application-bundle/`, `/reference/cli/`; in its source, on the branch `dev`: `tauri-utils/src/config.rs` (the hardened runtime is on unless one turns it off), `tauri-bundler/src/bundle/macos/dmg/mod.rs` (signs the image and doesn't send it to Apple), `tauri-macos-sign/src/{keychain,lib}.rs` (prints the name of the certificate); in `plugins-workspace`, branch `v2`: `plugins/updater/src/updater.rs` (swaps the app in one step where the disk can, else two renames, and asks for an administrator if it may not write). These were read at the newest state of each branch, not at a release, so Task 5 begins with looking at the release that gets pinned (its Step 0). **Read the versions that we pin before building:** the signed version (`requireSignedVersion`) and the swap in one step may not be in them.
  - GitHub: `docs.github.com/en/` with `repositories/releasing-projects-on-github/about-releases` (no limit on traffic, under 2 GiB for a file) and `linking-to-releases`, `code-security/…/immutable-releases` and `…/verifying-the-integrity-of-a-release`, `actions/…/using-artifact-attestations-to-establish-provenance-for-builds`, `actions/reference/runners/github-hosted-runners`, `code-security/…/configuring-private-vulnerability-reporting-for-a-repository`, `…/privately-reporting-a-security-vulnerability`, `…/adding-a-security-policy-to-your-repository`, `communities/…/configuring-issue-templates-for-your-repository`.
  - Others: `code.visualstudio.com/api/ux-guidelines/walkthroughs` and `/docs/configure/settings`; `culturedcode.com/things/support/articles/2803553/`; `linear.app/docs/start-guide` and `/docs/workspaces` (the demo workspace is only on the first).
- **Not found on any page:** whether a program that a signed app starts gets any of its limits or exceptions; in whose name the Mac asks when `claude` or `codex`, started by Nonlinear, want a folder; whether notices and a login item survive the change from an unsigned app to a signed one; whether the updater keeps Apple's attached answer. Tasks 2 and 5 try these.
- **In the code:** `prefs.rs`, `undo_rules.rs`, `0001_init.sql` (`settings`, `prefs`, `teams`), `window.rs`, `call.rs` and `edit.rs` of `wire`, `git.rs`, `login.rs`, `link.rs`, `tauri.conf.json`, `scripts/build-app.sh`; on the branch `screens-prefs` the pages of Settings and the first start.
