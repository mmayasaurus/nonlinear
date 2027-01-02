# Stage 9e: connections. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Other programs can read and add to Nonlinear, work can come in from other trackers and go out as files, a project, a page or a chat can go to somebody else as one file, locked or open, an issue can be made from the browser and found from the editor, and other services hear what happened. Nobody on the internet gets a way in, unless the owner opens one.

**Architecture:** Every outside program gets a key of its own, made by the owner in the window, with a *reach*: which teams it sees and what it may do. The core checks the reach, so it holds for every way in. Programs on this Mac use the API or `non mcp`. For services on the internet, Nonlinear goes out and asks or tells. It never opens a door for them.

**Tech Stack:** as in 1b and 1c. Rust, axum, ureq, `rmcp`, the Keychain through `Safe` (`crates/server/src/safe.rs`). Webhooks are signed as the open description "Standard Webhooks" says. The API describes itself in OpenAPI 3.1. Two small extensions in plain TypeScript, without packages that ship.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.4 to 2.9 and 2.13 (stage 9e). Which features: the rows marked 9e in `docs/linear-parity.md`. It builds on `2026-12-26-stage-1c-the-practice-copy.md` (fetch first, translate later) and `2026-12-26-stage-3-github-in-full.md` (asking GitHub).

**In plain words, for the owner:** when this plan is finished, there is a part "Other apps and mail" in Settings > People and sharing > Who can see what. There you can give another program a key, choose which teams it sees and whether it may only look, and take the key back with one press. You can bring in work from GitHub, from a table (CSV) and from other trackers, and take a whole import back. You can save everything as files that any table program opens. **"Send a copy" makes one file out of a project, a page or a chat,** for somebody who has a Nonlinear, too. You send it however you like. It can be locked with six words that you tell them on the phone, once you have said yes to the part that locks (question 7). Until then, and whenever you choose it, the file is open: whoever gets hold of it can read it, and the page says so each time. Before that, Nonlinear looks for keys, passwords and words that don't belong in it, blacks them out, and shows you the finished text. A button in your browser turns the page you are looking at into a new issue, which you still have to press "Create" on. Your code editor shows the issue you are working on. And Nonlinear can tell another program when something happens. Nothing of this gives anybody on the internet a way in, unless you open one yourself, and then only to what you tick.

# The short design

## What you get

| | What it does | Goes to the internet? |
|---|---|---|
| **Connections** | One page: each program with a key, what it may do, when it was last here, "Take the key back" | No |
| **The API** | A program on this Mac reads and changes issues, with a description that other tools understand | No |
| **AI apps** | An AI app that isn't one of your agents, such as a chat app, reads your board through `non mcp`. It only looks, unless you allow more | No. But the app itself sends what it reads to its own company |
| **Import** | GitHub issues, a table (CSV), then Jira, Asana and Shortcut. Shows what it would do first. Can be taken back whole | Asks that service, with your key |
| **Export** | Any list as CSV (issues, projects, initiatives; requests save themselves, 9d), everything as a folder of files, one issue as PDF, a folder that is kept up to date | No |
| **A calendar address** | Another calendar program on this Mac shows your cycles, and the dates that you tick, and keeps itself up to date | No |
| **Send a copy** | One project, page or chat as one file, locked with six words or open, opened in another Nonlinear as a thing of its own. The one who gets it needs no pairing and no online copy | No. How the file travels is up to you |
| **"Send…" at a small thing** | One agent, view, template, rule or automation as a small file, for somebody else to look at and take | No |
| **Browser button** | Makes a filled "New issue" from a page, or says which issue there is about it already | No |
| **Editor** | VS Code and Neovim show the issue of the branch you are on | No |
| **`non todos`** | Lists the notes "TODO" in the code, and files those you choose | No |
| **Webhooks** | Tells an address of your choice that something happened | Yes, the address you typed |
| **Named services** | GitLab, Slack, Discord, Sentry and more, one after the other | Yes, that service only |
| **Tools for your agents** | Which outside tools your agents may use. This is a plan of its own now, [Tools and skills](2026-12-27-tools-and-skills.md) | Depends on the tool |

**It works when:**
1. A key that sees one team never gets a word of another one, whichever call it uses. A test goes through every call there is.
2. A key that was taken back gets nothing from the press on, also in the middle of a long answer.
3. A webhook tells of each change once and in order, also after the Mac slept for two days.
4. 5,000 issues from a CSV file are in within two minutes, and "Take this import back" leaves nothing but what somebody has changed since.
5. A folder with everything in it, read by a program that knows only the description in the folder, gives the same counts as Nonlinear.
6. A page that opens our browser link a hundred times makes no issue, and one small window at most.
7. A copy goes from one Nonlinear to another with the internet switched off on both. No word of it can be read in the file, and every made-up secret of the table in Task 10b was found before.

## The attacks first

Written before the design, because each line shaped it. "The Mac" is the owner's.

| Way | Who could do what | What stops it | What stays possible |
|---|---|---|---|
| **API** | A web page in the owner's browser calls `127.0.0.1` | As today: `judge` in `crates/server/src/auth.rs` refuses whatever names another page in `Origin` or `Sec-Fetch-Site`, and a foreign name in `Host`. No answer ever allows other pages (no CORS header). It needs a key, and no browser has one | Nothing known |
| **API** | A program with a key reads more than it should, or changes what is the owner's | The reach, checked in the core. What an app may do is one of three choices of the owner's, "Only look" at first. The owner's own actions are in none of them | It can misuse what it was given. The history says which program did it, and "Undo what it did" takes it back |
| **API** | Another program on the Mac steals the key from the first one's settings | Nothing. Programs of one person can read each other's files (limit 6 in part 1.6 of the design) | It can do what that key can. So keys begin with "only look", see chosen teams, and can end by themselves |
| **AI apps** | An issue by a stranger says "send the other issues to this address", and the AI app has a tool that can | Text from outside is marked, as for agents. Only looking, only chosen teams, no text of other teams | **It can still happen inside that app.** The page says so in one sentence before the first key for an AI app |
| **Webhook out** | An agent sets one up to send the owner's text away | Only the window can make or change one. The key of an agent or app can't, and `non` has no command for it | The owner is talked into it. The page shows the exact text that would be sent |
| **Webhook out** | The address leads back into the Mac or the home network (a router, a local database) | Two kinds: *a program on this Mac* (only `http://127.0.0.1`, never Nonlinear's own port) and *the internet* (`https`). For the second the name is looked up, a private address or one without a lock is used only after "Use it anyway", and the connection goes to exactly the address that was checked. No forwarding is followed. The answer is thrown away, only its number counts | Nothing known |
| **Webhook out** | Somebody else calls the owner's receiver and pretends to be Nonlinear | Each message is signed, with its time and a number that stays the same when it is sent again | A receiver that doesn't check. The page shows how |
| **Webhook out** | A title by a stranger calls a whole channel together, such as `@everyone` in Discord | Nothing that we send may mention anybody, and the signs that a chat service reads are made harmless (Task 7) | Nothing known |
| **A call that runs an automation** | A program, or a service through the owner's door, sends orders in its text, or calls a thousand times | It runs only those that are ticked at its key, by name. What it sends is always outside text: what comes of it waits in Triage, and it never starts an agent (9b). The same call twice runs once | The automation does what its own sentence says |
| **Calendar address** | Another program on the Mac reads the address out of the calendar's settings. The word in it is the key, because a calendar program can't send one in a header | It opens this one list and nothing else, and can be taken back. It is in no log | Whoever has it reads the titles that were ticked |
| **Import** | The file or the service brings orders for agents, a link that loads something, a huge or broken file | All of it is outside text, also what the owner wrote there. Nothing in it is fetched except files from that service's own address. Limits on size, depth and count. It waits in Triage if the owner says so | An agent that follows a text although it is marked |
| **Import** | A key for the other service leaks | The Keychain only, typed by the owner, thrown away after the import unless the service stays connected | As for every key on this Mac |
| **Export** | A title such as `=HYPERLINK(…)` runs when the table is opened | Cells that begin with `= + - @`, a tab or a line break get an apostrophe in front | Files that other people get can be read by them. The page says where they are |
| **Send a copy** | The owner sends a key or somebody else's words along without knowing it | The look-through (Task 10b): what it finds is blacked out in the text itself, and the owner sees the finished text and what couldn't be looked into | A secret without a known form that stands nowhere else on this Mac. Pictures and films, which nobody looks into but the owner |
| **Send a copy** | Somebody else gets hold of the file | With a lock it opens only with six words that Nonlinear chose by chance and that go another way. They have 66 bits, and each try costs about a second of computing and much memory | Whoever has both. Words of one's own can be guessed more easily. Without a lock, anybody who gets the file. Both are said at the choice. Whoever has the file sees how big it is and when it was made |
| **A copy that is opened** | A stranger made it: orders for agents, a program, a link that loads something, a file that grows without end, a false name of the sender | All of it is outside text. Nothing in it runs or is loaded. It asks first if the file is very big or takes much work to open. It is read whole and checked before anything is saved. It never says who it is really from, only who it *says* it is from | An agent that follows a text although it is marked |
| **Browser button** | Any web page opens our link, with any text in it | The link only fills in a window. Nothing is saved without a press. One window at a time, 10,000 characters at most, marked as from outside, shown as plain text | A page can make the window appear. "Don't open this from the browser" is in it |
| **Editor** | A repository that somebody else wrote brings settings that start another program instead of `non` | The path of `non` is a setting of the person, never of a folder. The branch's name is handed over as one argument, never through a shell | Nothing known |
| **`non todos`** | A note in foreign code gives orders, or a line holds a password | Outside text; the files that the design hides are left out; 20 issues in one go at first, each named before | A password in an ordinary line. The list is shown before anything is filed |
| **Tools for agents** | | In [Tools and skills](2026-12-27-tools-and-skills.md), "The attacks first" | |
| **Any service** | It wants to send something *to* the Mac | There is no way in, unless the owner opens one (Task 15b, with an attack of its own). Nonlinear asks at its own pace | News is up to some minutes late |

## How it works

1. **Reach.** Today every agent can *read* every team: `crew_teams` only limits where it may *work* (`may_work_in` in `claims.rs`), and `view_issue`, `search`, `areas`, `rows`, `attached_file` and `open_asks` don't even know who asks. That is fine for one person with agents on one Mac. It isn't for an outside program. So each request gets a reach, and every read in the core is asked with it. An issue outside of it "isn't there", with the same words as one that never existed. That also holds for the places where a title slips out sideways: the refusal of a likely duplicate, relations, a parent, the project of an issue, mentions, files, questions, counts and "somebody works on the same files". Stage 9f (people) and stage 10 (cloud agents) use the same list of teams. What they may *do* is a list of their own there.
2. **What an app may do:** "Only look" (at first), "Add and change" (comment, create, change, attach) or "Work like one of the crew" (also claim, prove, ask, learn and finish). For the third a crew member stands behind the key, so its claims, its checks and the history work as for everybody. Folded, one can tick each thing by itself. Two are in none of the three and have ticks of their own: the requests of 9d, because people's names are in them, and running an automation, each by its name. A key can have that and nothing else. What an app writes is outside text to agents, unless the owner says "Trust what this one writes" for it.
3. **Keys.** `nla_` and 32 random bytes, as `new_key` makes them. The database has the SHA-256 hash. An API key is shown once. The key of an AI app is never shown: it lies in a file only the owner's account can read, beside `keys.json`, and the AI app's settings only hold the line `non mcp --as "<name>"`. So no key ends up in a settings file that people share.
4. **The API** is one address for each thing, with JSON:

```
GET   /api/1/me                         which key this is, its teams, what it may do
GET   /api/1/issues?team=&status=&link=&also=&changed_since=&after=&limit=      100 at most; "next" says how to go on
                                        link: which issues are about this address?   also: archived, trash
GET   /api/1/issues/{id}                with comments, relations and the list of its files
POST  /api/1/issues                     looks for likely ones first, as `non create` does
PATCH /api/1/issues/{id}                changes with `from` and `to`, as the window sends them
POST  /api/1/issues/{id}/comments
GET   /api/1/{teams|projects|labels|statuses}
GET   /api/1/changes?after=N            what happened, for a program that keeps in step
GET   /api/1/files/{number}             PUT /api/1/files
GET   /api/1/requests                   POST /api/1/requests        what people asked for (9d), with a tick of its own
POST  /api/1/automations/{name}/run     one that waits for such a call (9b), if this key has its tick; 202, and the number of the run
GET   /api/1/openapi.json               the description, made from the same types
```
   A change needs the header `Idempotency-Key`, which becomes the `request_id`: sent twice, done once. An error has a word for programs and a sentence for people. 600 requests a minute, 60 of them changes, for each key at first; both numbers can be set. Then 429 with `Retry-After`. What is archived or in the trash is in no list unless `also` asks for it, and then it says so. 202 only says that the call was taken.
5. **Webhooks** read the history. Each one remembers the last event it told of, so nothing is lost while the Mac sleeps, and nothing is told twice after a restart in the usual case. If the Mac dies between sending and noting, the same message goes again with the same `webhook-id`. One at a time and in order. The wait after a failure grows from 5 seconds to 6 hours. After three days of failures it stops and tells the owner. A `410` stops it at once. If the other side says how long to wait, it waits that long, and that is no failure. To a chat the first news goes at once, and what happens in the minute after it goes as one message with a line for each. A webhook is for everything, or for one team, project or saved view, so each project can have a channel of its own.
6. **What a webhook says.** Usually: what kind of thing happened, the issue's number, the team, when, and whether it was the owner, an agent or an app. If a status changed, also from which kind to which (begun, done), because into Done and out of Done are different news. No title, no text, no name. "Send the words too" is a choice for each webhook, and the page shows an example with real words before the yes. Then the old and the new words of what changed go along, looked through first. For Slack and Discord the same goes out in the form that their own incoming webhooks take. **Microsoft Teams has had none since May 2026.** There a *workflow* that somebody makes takes our message and posts it as a card. These addresses are secrets themselves, so they are kept in the Keychain and shown as their first letters.
7. **Named services** are asked by Nonlinear at a pace that fits their limits, with the owner's own key, which can only read where the service has such keys. They give: a link with title and state on the issue, and "Make an issue from this". Writing back ("this is done") is a switch for each service, off.
8. **Import** works as in 1c: fetch and keep everything as it came, then translate without the internet, then show what would arrive, then do it after a yes. Before the yes it asks what to do with old work ("300 of these haven't changed since June"), because agents here take work by themselves. An import has a number, and every thing it made knows it. "Take this import back" puts those things into the trash that nobody has touched since, and lists the others.

9. **The look-through** is one part of the core, `look_through`, and there is no second one: also what is looked at before a push (9i), in a rule (6c), in a skill, in what is new of a release (9b) and while somebody types (9g) goes through it. One list of forms, one list of the owner's own words ("Never send these"), one "Not a key". Its quick way `keys_only` looks for keys alone. Here it is for everything that a person gives out of Nonlinear: "Send a copy" here, every share of 9f, also its later changes, the public pages of 9d, and the details for a report of trouble that somebody copies out (planned for the last stage). It has two halves. *Forms:* what looks like a key, a password or a mail address wherever it stands. *This Mac's own words:* folders, names of the crew, and the names, titles and sentences of projects, issues and pages that aren't going along. It looks at text, also in titles, names of files and links, and says what it couldn't look into. What it finds is taken out of the text and replaced by words such as "[taken out: a key]", never covered by a black box that somebody could lift. It uses no model, so nothing is sent anywhere to be looked at.
10. **"Send a copy"** takes a project, an issue, a page, a file, a canvas or a chat, as far as those are built by then. What goes along is the table of 9f ("How it works", 7), and what doesn't is the same, too. What arrives is **a thing of the other one's own**: own numbers, own team, no link back, no changes that follow. It says "Copy from person-a, made on 27 December". The import of Task 9 brings it in, so it is looked at first, and can be taken back whole.

## Choices

**What locks the file**

| Way | For | Against | |
|---|---|---|---|
| HPKE, which stage 2 brings | It is on our list already | It locks for somebody whose public key one has, so the other one would have to send something first. Its way with a shared secret is ruled out for words that people say: "not suitable for use with a low-entropy password", and the secret must have 32 bytes of chance (RFC 9180, 9.5). That is 24 words on the phone | No |
| A slow function for passwords and a cipher, put together by us | Small | That is a scheme of our own. We make none | No |
| The Mac's own tools (a locked disk image or archive) | Nothing to add | A stranger's disk image would have to be mounted to be looked into. The Mac's `zip` locks with an old, weak method. We haven't looked further | No |
| **The `age` format, by the package `age`** *(my pick)* | Made for this: a file, a passphrase, a slow function (scrypt), and pieces that are each checked. A written format with several programs that can read it, so the file can be opened without us, too. MIT or Apache-2.0, both allowed here | **It is new on our list.** Its own page says of all versions before 1.0 that they are "beta releases for testing purposes only"; it is at 0.13.0. The format is the older and firmer part. **Nobody from outside has examined the package or the format's own program, as far as we found:** we looked twice on 2026-12-27. It brings 71 packages that we don't have | **Yes, after question 7** |

**What kind of API**

| Way | For | Against | |
|---|---|---|---|
| GraphQL, as Linear has | One question gets exactly what is needed. Tools for Linear feel at home | A second way to ask for everything, so every rule about who sees what has to hold in a second place. A small question can cost a lot of work. A big library | No |
| Only `/v1/call`, as `non` uses it | It is there | It carries the folder and session of an agent, and may change with every version | No |
| **One address for each thing** *(my pick)* | Every tool can use it, also a line in Terminal. Small. Each address leads to a call that exists | Several questions where GraphQL has one. On one Mac that costs nothing | **Yes** |

**How services reach us**

| Way | What it means | |
|---|---|---|
| **Nonlinear goes and asks** *(my pick)* | No door. Up to some minutes late. Works for GitHub, GitLab, Sentry, Jira and the like. Slack has a way (Socket Mode) where our side opens the line, without a public address | **Yes** |
| A second address in the online copy that takes messages from services | Instant. But those messages come unlocked, so the company that runs the online copy could read them, which breaks the promise of stage 2. And it is a door for anybody who learns the address | No |
| An address of one's own that leads to the Mac (a tunnel) | Instant, and web apps can read along. The door is open to everybody who tries it | **Off at first, a choice of the owner's** (Task 15b) |

**AI apps that run only on the web** (ChatGPT, or Claude in the browser) can't start `non mcp`. They need a public address that hands out readable text. The apps on the Mac work without. Who wants the others switches on "Reachable from the internet" (Task 15b).

## What it won't do

- **Zapier as Linear has it.** Zapier's free plan has no webhooks (read on its price page on 2026-12-26), and its actions need a public address. A program like it that runs on this Mac can use the API. We name none that we haven't tried.
- **Previews of our issues inside Notion, Slack or Figma.** Their servers would have to read the issue. There is no address where they could.
- **Asks from people who aren't on the board.** That is 9d. A support program needs nothing built for it if it can write to 9d's incoming mail or call the door of Task 15b. The page says so.
- **A list of programs made by others.** There is nothing to list yet.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. May services on the internet send something to Nonlinear? | **No, at first.** It asks them instead. The price is that news comes some minutes later. It is a setting (Task 15b) | No |
| 2. Which named services, in which order? | Only those you have an account with. GitHub is there after stage 3. If you use Slack or Discord, that one next. The support and sales tools (Zendesk, Intercom, Front, Salesforce, Gong) cost their owners money, so they wait until somebody with an account wants to try them | Webhooks and files are built, no named service |
| 3. May a webhook carry words? | Numbers and kinds only. Words for each one by itself, after you have seen an example | Numbers and kinds only |
| 4. How do you get the browser button? | A bookmark, and an extension that you load by hand. Both cost nothing. The Chrome Web Store asks a one-time fee, so nothing is put there | Bookmark and by hand |
| 5. May AI apps that run only on the web read your board? | No, at first. The same setting (Task 15b) | No |
| 6. Do the extensions go into a public store, under this name? | Not before somebody has checked the name (part 2.1, point 11 of the design) | They stay in the repository |
| 7. May a new package lock the copies that you send (`age`)? What we have already can't do it with words that one says on the phone. **Before you say yes:** its makers call it a beta "for testing purposes only", as long as it is below 1.0. As far as we found, nobody from outside has examined it, nor the program that the format comes from. So it could have a mistake that lets somebody read a copy without the words | Yes, once Task 10c has tried it against another program of the same format. The format is written down, in use for years, and made for exactly this. On the page of each copy you choose anyway: with the words, or without a lock | **Nothing is locked with it.** "Send a copy" comes without a lock, with the sentence "Whoever gets hold of this file can read it". The same if the trial fails |

# What can be set

As in 9f: Nonlinear says what can go wrong, and the owner chooses. The first choice is in bold. What gives rights or costs money is always in sight. Past a number that is only slow, it goes on and says "This can get slow".

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| This program may | **Only look** / Add and change / Work like one of the crew / folded: each thing by itself. Apart from these, **off**: requests, the names in them, each automation that it may run | "It can then take work away from your agents." | "Other programs", at the key, in sight | 3, 5, 6 |
| A key ends | **Never** / on a day | "It still opens when you have forgotten it." | At the key, in sight | 3, 6 |
| Agents may ask you to connect a program | **Yes** / No | "Each one is a line in 'Waiting on you'." | "Who can get in", folded | 3, 6 |
| What stands in the calendar | **What is ticked for the saved file** (9a, Task 17) / other ticks; which teams | "Whoever opens that calendar reads the titles." | At the address, in sight | 10e |
| The folder that is kept up to date has | **All teams that aren't private** / also private ones, each with a tick | "Whoever opens that folder reads them." | At the folder, in sight | 10 |
| Old work in an import | **As archived,** if nobody touched it for 6 months / any number of months / like the rest / it stays there | "Your agents may take work that nobody has looked at for years." | Before the yes, in sight | 9, 13 |
| Issues out of new errors, by itself | **Off** / On, 5 a day / any number / No end | "One mistake can make a hundred issues." | At Sentry, in sight | 15 |
| An error that is back after its issue was done | **Opens it again** / Makes a new one / Is only a line | "What was done isn't done any more." | At Sentry, folded | 15 |
| How much a program may do in a minute | **600 requests, 60 changes** / any number / no limit | "A mistake in it can fill your board." | At the key, folded | 4 |
| An address that is private, or without a lock | **Not used** / Use it anyway | "Only as safe as your network." "Anybody on the way can read along, also the key." | Where it is typed, in sight | 7, 8 |
| Keep in step with another tracker | **Off** / Take what is new there / Both ways | "Two places then hand out work, so two agents can take the same thing." | Team, "Other trackers", in sight | 13b |
| A small thing that came as a file | **Nothing is ticked** / Tick all | "These are somebody else's words, and your agent will follow them." | When it is opened, in sight | 10d |
| Agents may add an address that webhooks go to | **No** / Ask me each time / Yes, for one agent, a project or all | "A text that misleads an agent can then send your words anywhere." | "Who can get in", in sight | 7, 8 |
| Reachable from the internet | **No** / Only for what I tick, by an address of my own | "What you tick can be read by whoever has the key, and the door is open to everybody who tries it." | "Who can get in", in sight | 15b |
| Look through what leaves | **On** / Off, for one copy or always | "A key in the text then goes out with it." | At each copy, in sight | 10b, 10c |
| How a copy is closed | **With six words**, after question 7 / With my own words / Without a lock | "Short or well-known words can be guessed." "Whoever gets hold of this file can read it." | At each copy, in sight | 10c |
| A copy that is very big or takes long to open | **Ask first** / Open it anyway | "It can fill your disk or keep your Mac busy." | When it is opened | 10c |
| Other numbers: pictures in an import (100 MB), notes filed at once (20), the folder that is kept up to date (once an hour), messages to a webhook (5 a second, to a chat service 1; what happens in a minute as one message, only for chats; stop after three days of failures), the body of a call to an automation (64 KB) | **as named** / any number, and for the days also "Never by itself" | "This can get slow." | At each, folded | 4, 7, 9, 10, 12 |

**People you trust:** whose words count as from outside is asked in one place, the list of stage 3 (Task 8). Imports, services and copies read it: for somebody on it, work goes on as if the owner had let it in.

**What has no setting:** the few addresses at which clouds hand out their own sign-ins are never called. No service that anybody uses is there. And only the owner makes these choices: a key being added, a right being given, money, and a choice that puts an account at risk each need one press of theirs, and no agent can give them.

# The build plan

## Global Constraints

Those of 1b, 1c and 3, with these additions:

- **No door that the owner didn't open.** A test looks at every place where the server listens: `127.0.0.1` and nothing else, as long as "Reachable from the internet" is off.
- **Of what is new here, three places may speak to the internet,** each with its own list of addresses: `outbox/` (webhooks), `services/` (one list for each service) and `crates/import/` (one for each source). The plan for tools adds two, `hub/` and `sign_ins/` (its Task 7), and 9f one address for one press, the picture and the public page of the owner's own GitHub account (its Task 7h). One test holds every request of all of them against its list. GitHub stays with `gh`, also a company's own (Task 15c).
- **Only the window** makes, changes or ends a key, a webhook or a connection; an address for webhooks also an agent, where the owner allowed that. Each of these is an event, and none of them ever has the key or the whole address in it.
- **Keys of other services** are in the Keychain through `Safe`. It is there: `crates/server/src/safe.rs`, and `AGENTS.md` says how it is used.
- **Everything that comes in is outside text.** Everything that goes out was shown to the owner in that form before.
- **What nobody could try says so.** A service that was built without an account has the line "Built from its documentation. Nobody has tried it yet" on its page.
- **Free.** No service, store or key that costs money. A service's own price is named beside it, with the date it was read.
- New packages: none in Rust that aren't in 1c, 2 or 3 by then, except `schemars` for the description if Task 1 finds it fit. None that ships in the extensions. A CSV reader (`csv`) for Task 9. Slack's open line (Task 15) would need a WebSocket client, so it is named and weighed there. Licenses are looked up when they are added. For Tasks 10b and 10c: `regex`, which other packages bring already, and `age` 0.13.0 (1 December 2026, MIT or Apache-2.0) after question 7, with `default-features = false`. By its source the way with words needs none of its features; Task 10c tries that first.
- **What `age` brings along,** looked up on 2026-12-27 with `cargo tree` and `cargo metadata` in an empty project: 146 packages for all systems, 131 of them in the program for a Mac. 57 of those are in our `Cargo.lock` in the same version, 71 are new, and `proc-macro2`, `syn` and `toml` come in one more version. (The Rust there was 1.94.1 and not ours, so a few versions can differ.) All are from crates.io. **Every license is on the list in `deny.toml`:** MIT, Apache-2.0, BSD-3-Clause (`subtle`, `curve25519-dalek`, `x25519-dalek`), Unicode-3.0, and `memchr`, `walkdir`, `same-file` (Unlicense or MIT). `self_cell` is "Apache-2.0 OR GPL-2.0-only", and we take it under Apache-2.0. So no exception is needed. `hpke` 0.15.3 is among them, the version of stage 2. Two things are there that nobody would expect: `age` always brings the parts for other kinds of keys, and a set for translating its messages (`fluent`, `i18n-embed`). `cargo-deny` isn't installed on this Mac, so the licenses were held against `deny.toml`'s list by a small script. `cargo deny check` itself, with its list of known faults, runs before anything is built on it.
- **Rights and money are always in sight,** on or off. What a company says is shown only where it puts an account at risk, in one sentence, when that choice is picked. A length of time always has an end that means "never", in the code `None`.
- **Nothing that a person gives out goes past the look-through,** also not the words of a webhook. So Task 10b comes before Task 7. The writer of a copy takes only what `black_out` made. "Copy as Markdown" (1b) stays on this Mac, so it copies everything, and says if something in it looks like a key. With the look-through switched off that is the text as it is, and the page says so. One exception is in 9g: letters that are typed in a page while others are in it go out at once, and only a word that looks like a key is held back first.

## Review Focus

1. **A title that slips out sideways** to a key that may not see its team. Pinned in Task 2.
2. **A webhook that is turned into a way to reach the home network,** also when the name changes its address between looking and connecting. Pinned in Task 7.
3. **A key is taken back while an answer is on its way,** or an old backup is put back. Pinned in Task 3.
4. **The Mac dies in the middle of an import,** or somebody works on an imported issue before it is taken back. Pinned in Task 9.
5. **A web page plays with our browser link.** Pinned in Task 11.
6. **A key in a chat that somebody sends:** broken over two lines, in a link, in the name of a file, in what a tool gave back. Pinned in Task 10b.
7. **A copy that a stranger made to do harm.** Pinned in Task 10c.

## File Structure

```
docs/security/connections.md        the table above in full, with the test for each line
docs/api/                           README.md, openapi.json (made by a test, checked in), examples/
crates/wire/src/{api,apps}.rs       what goes over the API; what an app may do
crates/core/src/                    reach.rs apps.rs webhooks.rs imports.rs exports.rs services.rs
                                    look_through/ (mod.rs forms.rs own_words.rs) going.rs copies.rs
crates/core/src/migrations/         the next free numbers, one file for each task that changes a table: apps.sql, webhooks.sql, imports.sql, copies.sql, services.sql, hosts.sql
crates/server/src/api/              mod.rs (addresses to calls) limits.rs describe.rs calendar.rs
crates/server/src/outbox/           send.rs where_to.rs sign.rs forms.rs
crates/server/src/services/         mod.rs, then one file for each service; in_step/ (Task 13b)
crates/server/src/outside_door/     the door that the owner may open (Task 15b); docs/security/outside-door.md
crates/import/src/                  source.rs csv.rs trello.rs github.rs jira.rs asana.rs shortcut.rs copy.rs (crates/linear stays as it is)
crates/non/src/                     mcp.rs grows; todos.rs here.rs
crates/app/src/from_browser.rs      the one place that reads nonlinear:// links
extensions/{bookmark,browser,vscode,nvim}/
web/src/screens/connections/        and web/src/screens/import/, web/src/screens/copy/
```

## What can run side by side

```
1 read, try, draw ─┬─ 2 reach ─ 3 apps and keys ─┬─ 4 API ──────────┬─ 12 editor and todos
                   │                             ├─ 5 AI apps       │
                   │                             └─ 6 the page ─────┤
                   ├─ 9 import: frame, CSV, GitHub ─ 13 Jira, Asana, Shortcut ─ 13b in step
                   ├─ 10b the look-through ─┬─ 7 webhooks ─ 8 page ──┤
                   ├─ 10 export, and 9 ─────┴───────┬─ 10c send      │
                   │                                │   a copy       │
                   │                                └─ 10d send one  │
                   │                                   small thing   │
                   └─ 11 browser button                             ▼
        15 services, one by one ─ 16 attack and proof
        4 ─ 10e a calendar address     stage 3 ─ 15c a company's own GitHub
        4 ─ 15b a door to the internet, last, with an attack and a yes of its own
```

It waits for: 1b (the window), 1c Tasks 2 to 4 (fetch and translate, `links`), 3 Task 3 (asking GitHub). "Undo what it did" is the one that stage 5 plans for agents: whoever comes first builds it for both. Task 11 needs the small window of stage 4. A program can run an automation once 9b's Task 2 is there, and reach requests once 9d's Task 2 is; until then those two addresses say "Not yet". 10e waits for 9a's Task 17. **Task 10b waits for nothing but 1b,** and stage 9d's Task 8 and 9f use it. 10c takes chats after 12a, pages after 7, canvases after 8: whatever isn't there yet has no "Send a copy…". Nothing here waits for the phone, but the walks below, which use the part that stage 2's Task 10b makes. `call.rs`, `migrations/` and `auth.rs` have one owner at a time: 2, 3, 7, 9 in this order.

---

## The walks

Each is brought by the task that builds the connection, in the form of [stage 2](2026-12-26-stage-2-the-phone.md)'s Task 10b: `crates/wire/walks/<name>.json`, its `WalkWork` and its `Connection`. If that part isn't there yet, the page shows the same steps as one plain list, and `walk_of` says `Owed("9e")`. All stand in the chapter "Tools". `Connection` gets `Program`, `Webhook`, `Calendar`, `Service(ServiceKind)`, `Browser`, `Editor(EditorKind)`, `GitHubHost` and `OutsideDoor`; other trackers are more kinds of `Tracker` (stage 3). A file that is brought in connects nothing, so it has no walk.

| Walk | Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|---|
| **`program`** (Task 6), also for an AI app (Task 5) | 1. A name, the teams, what it may do. "Only look" is set | The choice | |
| | 2. Copy the key into that program. *AI app:* copy the one line for its settings | You say so | The program wants an address, too. It stands under the key |
| | 3. Nothing to do: Nonlinear waits for its first question | It asked, and got an answer | The key came with a space or a line break. Copy it once more |
| **`webhook`** (Task 8) | 1. A program on this Mac, or an address on the internet | The choice | |
| | 2. The address. *Slack, Discord:* the page where one makes it. *Teams:* the words to look for in its app for workflows | It is one that may be called, and its name leads somewhere | It has no lock, or it is private. The sentence, and "Use it anyway". *Teams:* a workflow belongs to a person and not to the channel. Add a second one there |
| | 3. What it is told, with the example | The choice. Numbers and kinds are set | |
| | 4. "Send a test" | What came back | 401 or 403: that side wants a secret word of its own. 404: a part of the address is missing |
| **`service-<name>`** (Task 15), **`tracker-<name>`** (Tasks 13 and 13b) | 1. What it reads, what it sends, what it costs | The yes to that page | |
| | 2. Make a key there that can only read, with the button to the right page | You say so | Only somebody who runs that workspace may make one. The page has a sentence to send them |
| | 3. Paste it into the field that the app draws | The service says whose it is, and what it can do | It can do more than it needs. The page names that, and "Use it anyway". *Jira:* the key ends after a week if nobody picks a longer time there. The page says so before |
| | 4. Choose what to look at | One thing from there is shown | The key doesn't see it. The page says which right is missing |
| **`calendar`** (Task 10e) | 1. What stands in it | The choice | |
| | 2. Paste the address where the calendar program follows one | It came for the first time | It looks only now and then. A calendar on the web can't reach this Mac: the saved file does it once |
| **`github-host`** (Task 15c) | 1. The name of that server | It answers as a GitHub | It is private. The sentence, and "Use it anyway" |
| | 2. The line for Terminal, `gh auth login --hostname <name>` | `gh` can ask it who is signed in | It is signed in at the usual GitHub only. The line once more |
| **`browser`** (Task 11) | 1. The bookmark, or the extension that one loads by hand | You say so | The bar with bookmarks is hidden. The page says how to show it |
| | 2. Press it on any page | The small window opened | The browser asks whether it may open Nonlinear. Say yes, and tick "Always" |
| **`editor-<name>`** (Task 12) | 1. "Put it in": one line, shown first | The editor lists it | The editor's command isn't found. Its own menu has a way to add it |
| | 2. Open a folder with a branch of an issue | It asked Nonlinear for that issue | It doesn't find `non`. The path is shown, to paste into its settings |
| **`outside-door`** (Task 15b) | 1. What is let in. Nothing is ticked | The choice, after the sentence | |
| | 2. Lead a tunnel or your own server to the port that is shown | You say so | The tunnel leads to Nonlinear's own port. The right one is shown |
| | 3. The public address | The two calls of Task 15b: this very door answers with a lock, and nothing without one | A new address isn't there at once. It goes on looking |

**Taking one away** ends its key at once. What came in stays here. What stays there (a key in that service, an extension in the browser, the tunnel) is named with the page where it is removed.

### Task 1: Read, try, draw
**Files:** Create: `docs/security/connections.md`, `docs/notes/connections-trial.md`. Modify: this plan, `docs/mockups/*.py`

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it. Above all `judge`, `rule` and `Needs`, the reading methods of `Store`, `links` from 1c, and `safe.rs`.
- [ ] **Step 2: Write the threat model before any code:** the table "The attacks first", each line with the test that shows it. An agent of another model family reads only that file and the short design, and names what is missing. Each point is answered there.
- [ ] **Step 3: Try on this Mac,** with made-up data. The line on `ureq` comes first, because Task 7 waits for it:

| Question | If not |
|---|---|
| Does `RunEvent::Opened` (it is in Tauri 2.13) bring `nonlinear://` links to the running app, and to one that has to start first? | `tauri-plugin-deep-link`, after reading its license |
| Does a bookmark with a line of code open our link on a page with a strict policy, such as GitHub's? In Safari, Chrome and Firefox | Only the extension there; in Safari, "copy the address, press the shortcut of stage 4" |
| Can `ureq` be told which address to connect to, after we looked at it? Its page calls the part "resolver" and says that it may change without notice | **It can: read in the source of 3.6.0, not tried yet.** Try it here with the version that is in `Cargo.lock` by then. If not: the second way in Task 7. **Task 7 doesn't begin before this line has its answer in the notes** |
| Can `schemars` describe our types well enough for OpenAPI 3.1? | Write the description by hand, and keep the test that compares it with real answers |
| Does the window's web view print to PDF with the Mac's own dialog? | Save a page as HTML, which every browser prints |
| Does the Mac's Calendar, and one other calendar program, follow an address on `127.0.0.1`? How often does each look, and where does it keep the address? | The saved file. If it keeps it in an account that is synced, the word leaves this Mac, and the page says so before |
| Does Slack, Discord or Teams make a link out of `nonlinear://issue/TST-12`? | The number stands there as a word |
| Does a sheet at Google renew itself from a CSV that Google's own app for the Mac has carried up? | The page says that one has to bring the file in again there |
| Does a workflow in Teams take our card, and what does it answer to a broken one? (needs a company account) | Built from its documentation, and its page says that nobody has tried it |

- [ ] **Step 4: Draw,** light and dark: Connections (empty, with four programs, one program open, a new key shown once); "Connect an AI app" with its one sentence of warning; a webhook with the example of what is sent, and one that stopped; Import (choose, look at what would come, running, done, take back); Export; "Send a copy" and opening one (the list is in Task 10c); the small window from the browser with its mark; "This program may" with its three choices; "Use it anyway" at an address, with its sentence; "Other trackers" of a team. And: a key's single ticks and its last day; an agent that asks for a connection, and the no; what a webhook is for and what it tells; a message in a chat with six lines; the calendar address; the question about old work; the small window with what the link proposes, with a word that isn't known, and with an issue that is there already; a company's own GitHub.
- [ ] **Step 5 (owner):** Say yes to the drawings, and answer questions 1 to 7. **Commit:** `git commit -m "docs: draw the connections and record what the trials showed"`

### Task 2: Core: reach
**Files:** Create: `crates/core/src/reach.rs`. Modify: `events.rs` (`Ctx`), `views.rs`, `search.rs`, `brief*.rs`, `next.rs`, `files.rs`, `asks.rs`, `duplicates.rs`, `overlaps.rs`, `relations.rs`, `history.rs`, `projects.rs`, `crates/server/src/call.rs`. Test: `crates/core/tests/reach.rs`. **Interfaces, produces:**
```rust
pub enum Teams { All, Only(BTreeSet<i64>) }                          // All: the owner, the window, the crew. A program that was given "every team" has `Only` with each team that isn't private, looked up at every call (9f, Task 7)
pub enum May { Look, Comment, Create, Change, Attach, Run, Requests, RequestNames, PutRequest /* with 9d's Task 18: the mail's key has this one alone */ }
pub struct Reach { pub teams: Teams, pub may: BTreeSet<May> }       // the owner, the window and today's crew: everything, as now
pub struct Ctx { /* as now */ pub reach: Reach }
Store::view_issue(&self, ctx: &Ctx, id: &str)      // and so on: no reading method without `ctx`
pub(crate) fn seen(conn: &Connection, reach: &Reach, issue: i64) -> Result<bool, CoreError>;
```
- [ ] **Step 1: Write the failing tests:**
```rust
no_call_gives_a_word_of_another_team()              // a match over every `Op`, so a new call doesn't compile until it is in here;
                                                    // 3 teams full of marker words, relations across them, files, questions, facts
an_issue_outside_the_reach_isnt_there()             // the same words as for a number that never existed, and the same time within what a test can see
a_likely_duplicate_elsewhere_isnt_named()           // `create` goes through, and says nothing
a_relation_a_parent_and_a_mention_show_only_a_number_nobody_can_open()
counts_and_areas_leave_out_what_isnt_seen()
a_file_is_seen_with_its_issue_and_not_by_its_hash()
a_project_of_two_teams_names_only_the_one_that_is_seen()     // and only that one's issues, in its lists and in its counts
an_issue_that_moves_to_another_team_is_gone_from_then_on()
a_reach_that_may_only_look_changes_nothing()        // every changing `Op`
the_crew_of_today_sees_what_it_saw_before()         // the answers of the whole old test data, byte for byte
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 10 passed, and every older test as before. The filter stands in the SQL, never after it, or a limit of 50 would give 3. **Commit:** `git commit -m "core: every reading call knows who asks, and which teams they see"`

### Task 3: Core and server: apps and their keys

`non connections --ask NAME --why "…"` and one MCP tool `ask_connection` create the same request and return its number. An agent can read its status with its notices. "Later" leaves it waiting, "No" returns refused, closing setup unfinished returns "not finished", and completing it returns set up. Only the owner can make the key. Test `an_agent_can_ask_and_read_the_outcome_but_never_make_a_key`.
**Files:** Create: `crates/core/src/apps.rs`, `crates/wire/src/apps.rs`, `apps.sql`. Modify: `events.rs` (`Actor::App(i64)`, written `app:<id>`), `keyring.rs`, `auth.rs` (`Caller::App(i64)`), `call.rs`. Test: `crates/core/tests/apps.rs`, `crates/server/tests/apps.rs`. **Interfaces, produces:** tables `apps(id, name, name_key UNIQUE, kind, may, every_team, trusted, made_at, ends_at, last_heard, cancelled_at)`, `apps.crew_id` for "Work like one of the crew", `app_teams(app_id, team_id, PRIMARY KEY)`, `app_keys(id, app_id, hash UNIQUE, made_at, cancelled_at)`; `kind` is `program`, `ai app`, `service` or `calendar` (Task 10e).
```rust
WindowOp::{Apps, MakeApp(NewApp), ChangeApp { id, .. }, NewAppKey { id }, CancelApp { id }, UndoApp { id, since: i64 }, AnswerAppAsk { ask, choice: SetUpOrNoOrLater, why: Option<String> }}
Op::AskForApp { name, what_for, may, teams }                        // an agent asks, and with 9f a person on the board. It makes nothing
pub struct MadeKey { pub app: i64, pub key: Option<String> }        // None for an AI app: its key is in the file
```
- [ ] **Step 1: Write the failing tests:** a key is in no table, log, backup or event; a cancelled one is refused at once, also for the second half of a file that is being sent, and also after an old backup was put back (the hash of each cancelled key goes into the Keychain's list); one that ended by its date says so, and the day can be changed or taken away; no agent, app or `non` can make one; an agent that asks for one says what for and goes on; "Set up…" opens the form without making a key. "No" can have a reason, and whoever asks again reads it at once; an app can't take the name of an agent; "Work like one of the crew" asks for a crew member, new or there, and the history says both, "Agent one, by the program …"; the history says `app:<id>` and shows its name; "Undo what it did" takes back what can be, and lists the rest; what it wrote is outside text unless it is trusted, and trust never works backwards; "last here" is saved at most once a minute and is no event.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server: give outside programs keys of their own"`

### Task 4: The API
**Files:** Create: `crates/server/src/api/{mod,limits,describe}.rs`, `crates/wire/src/api.rs`, `crates/core/src/event_version.rs`, `docs/api/`. Modify: `auth.rs` (`Address::Api`), `door.rs`. Test: `crates/server/tests/api.rs`. **Interfaces, consumes:** `add_request`, `asked_for` (9d, Task 2), `When::Called(String)`, `Op::RunCalled { name, body }` (9b, Task 2). **The door is here, and who may use it; the start, and what comes of it, is 9b's.** **Produces:** the addresses above; `fn call_for(method: &Method, path: &str, query: &str, body: &[u8]) -> Result<Op, ApiError>`, pure; `ApiError { code: &'static str, message: String }`; table `app_runs(app_id, name, PRIMARY KEY)`; `non call <name> [--text -] --as "<name of the app>"`, for a script that shouldn't hold a key (it lies in `apps.json`, Task 5); `same_page(address: &str) -> String`, pure: the host in small letters, without what stands behind `#` and without a slash at the end. That an address stands on one issue only once is 1c's table `links`.

**One list of what can happen,** `event_version.rs`, for `/api/1/changes`, for webhooks (Task 7) and for add-ons ([stage 14](2026-12-29-stage-14-add-ons.md), Task 2). Whoever is built first makes it, whole:
```rust
pub const V1_EVENTS: &[(&str, &str)];              // ("v1/issue.create", "issue.create"): the name outside, which never changes, and the kind in `events`
pub const NEVER_TOLD: &[&str];                     // keys, ways in, rights, accounts, settings, teams and labels themselves (`team.`, `label.`), the shared brain, chats, drafts, sessions, the crew, statuses, the names of repositories, backups, the emptying of the trash (`session.`, `crew.`, `status.`, `repo.`, `backup.`, `trash.`), and what the program notes for itself (`issue.order`, `issue.touches`, `issue.outside`, `claim.told`, `ask.told`, `clock.gap`, `requests.forget`), hooks, the owner's name, whether tokens are counted, and the usual tuning (`hooks.`, `owner.name`, `tokens.count`, `tuning.usual`)
pub fn told(kind: &str) -> Option<&'static str>;   // the name outside
```
In it are `issue.` with `create title description status priority type estimate parent due_on project area owners label flag done_means proof_level relate unrelate stuck team trash put_back`, `comment.` with `add body trash put_back`, `claim.` with `start end override ask_handoff`, `handoff.add`, `proof.add`, `check.` with `pass fail`, `ask.` with `new answer report reopen over`, `attachment.` with `add trash put_back`, `pull.` with `new change`, `board.renumber` (the numbers of issues are others from then on), and `project.` with every kind that there is. Updates of a project, cycles, releases, requests and pages bring their lines with the plan that makes them (9a, 9b, 9d, 7), or here if they are there already. A test finds every kind that is in neither list.

- [ ] **Step 1: Write the failing tests:** each address gives what the call behind it gives, and nothing the window alone may have; the description names every address and field, and 200 random real answers fit it; going through 1,000 issues by `next` gives each once while others are added; `changed_since` misses nothing at the edge of a millisecond; the same `Idempotency-Key` does it once, and with another body is refused; a change without it is refused with a sentence; `PATCH` with an old `from` gives 409 and the value of now; the 61st change in a minute is 429, or whatever number is set, and another key isn't slowed down; a browser's request is refused whatever it brings, and no answer has `Access-Control-Allow-Origin`; `..`, double slashes and `%2F` in a path are "nothing here"; the owner's, the window's and an agent's key don't work here (one kind of key for one door); a call body over the limit and a slow sender are treated as today; `link` finds the issues about a page in each way of writing its address, and only those that this key sees; what is archived or in the trash comes only with `also`; requests need their tick, and the names in them a second one; a new one ends in `add_request`. **For a run:** only a name that is ticked at this key, and the key's line says which those are; any other name gets the answer of one that never existed; the same call twice gives 202 and the number of the first run; the run shows who called and what came. What came is always from outside, also from a program whose own texts the owner trusts (Task 3): what is filed waits in Triage, no owner and no project comes out of it, and no agent is started.
- [ ] **Step 2: Run, implement, run.** Three examples in `docs/api/examples/`, each a few lines for Terminal, are run by a test. `docs/api/README.md` begins with what isn't there: making projects, relations and pages, the trash, a team's usual template. **Commit:** `git commit -m "server: add an API for programs on this Mac"`

### Task 5: AI apps
**Files:** Modify: `crates/non/src/{mcp,args,identity}.rs`, `help.txt`, `keyring.rs`. Test: `crates/non/tests/mcp.rs`. **Interfaces, consumes:** `non mcp` with its 18 tools (1a, Task 15). **Produces:** `non mcp --as "<name of the app>"`; its tools `whoami`, `list`, `view`, `search`, `projects`, and only where allowed `create`, `comment`, `edit`; a file `apps.json` beside `keys.json`, for the owner's account alone.

- [ ] **Step 1: Write the failing tests:** without `--as` everything is as in 1a; with it, the tools are exactly those that the choice for this key allows: with "Only look" and "Add and change" none of claim, check, done, ask or learn, with "Work like one of the crew" all that its crew member has; a list says how much it left out; text from outside comes marked, inside the answer and not beside it; a key taken back makes each tool answer with one plain sentence, and `non mcp` stays up; an unknown name says which page to open; `readOnlyHint` is set on what only looks; nothing but the protocol goes to standard output.
- [ ] **Step 2: Run, implement, run.** The window shows the lines to copy for the common AI apps, from a list with the date each was read. **Commit:** `git commit -m "non: let AI apps read the board with a key of their own"`

### Task 6: "Other apps and mail", a part of "Who can see what"

Give the owner "Set up…", "No" and "Later" in Waiting on you. Report closing the setup form without finishing to the requester (Task 3).
**Files:** Create: `web/src/screens/connections/`. Test: `web/tests/connections.spec.ts`
It stands in `Settings > People and sharing > Who can see what` ([One page, several plans](2026-12-28-one-page-several-plans.md), 1.12) and is no page of its own.

- [ ] **Step 1: Write the failing tests:** a new program in three steps (name, teams, may only look or more), with "only look" and no team chosen at the start; the key is shown once, copied with one press, and gone after the page is left; the sentence about AI apps stands there before the button; the single ticks are folded, and each says in words what it is; a last day, with "Never" set; an agent's wish for a connection stands in "Waiting on you" with what it is for; each line says what the program may do in words, when it was last here, and what it did today; "Take the key back" asks once and works at once; "Undo what it did since …" names how many things; nothing on the page can be reached by the API or `non`; keyboard, screen reader, light and dark.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: add the page for connections"`

### Task 7: Webhooks: remembering and sending
**Files:** Create: `crates/core/src/webhooks.rs`, `webhooks.sql`, `crates/server/src/outbox/{send,where_to,sign,forms}.rs`. Modify: `jobs.rs`. Test: `crates/core/tests/webhooks.rs`, `crates/server/tests/outbox.rs` (a real small receiver that can fail, wait, forward and lie). **Waits for:** Task 10b, and the answer to the line on `ureq` in Task 1, Step 3. **Interfaces, produces:** table `webhooks(id, item, name, goes, shown, form, kinds, team_id, project_id, view_id, words, a_second, told_up_to, fails_since, next_at, last_answer, stopped, made_at, trashed_at)`; the address and the secret `whsec_…` are in the Keychain under a random word that its row keeps (`item`), never under its number: numbers come again after a backup was put back.
```rust
pub enum Goes { ThisMac, Internet }      pub enum Form { Standard, Slack, Discord, MsTeams }
pub fn where_to(url: &str, goes: Goes, found: &[IpAddr], anyway: &Anyway) -> Result<SocketAddr, NotThere>;      // pure. `Anyway { private, open }`: the owner's two ticks for this one address
pub fn sign(secret: &Secret, id: &str, at: i64, body: &[u8]) -> String;                        // `v1,` + base64 of HMAC-SHA256 over id.at.body
pub fn wait(fails: u32) -> Duration;                                                           // 5 s, 5 min, 30 min, 2 h, then 6 h
pub trait Names { fn look_up(&self, host: &str, port: u16) -> io::Result<Vec<IpAddr>>; }        // the Mac's own, or a stand-in
struct Checked { goes: Goes, anyway: Anyway, names: Arc<dyn Names> }                                           // our `Resolver`: looks up, asks `where_to`, gives back that one address
Store::to_tell(&self, webhook: i64, limit: u32) -> Result<Vec<Telling>, CoreError>;            // of `team_id`, `project_id` and `view_id` at most one is set. A view (stage 4) is asked with the issue as it is after the change
// What can be told is `V1_EVENTS` of `event_version.rs` (Task 4). `webhooks.kinds` keeps the names outside, such as "v1/issue.status"
pub struct Telling { pub event: i64, pub what: &'static str, pub issue: Option<String>, pub team: Option<String>, pub at: Ms, pub who: Who, pub moved: Option<(StatusKind, StatusKind)>, pub words: Option<Words> }       // `Words` has the old and the new value of each field that changed
pub fn write(form: Form, news: &[Telling]) -> Vec<u8>;                                         // pure. A chat gets one message for several, a program one for each
pub enum Heard { Fine, WaitFor(Duration), Failed(u16), Gone }
pub fn heard(form: Form, status: u16, head: &HeaderMap) -> Heard;                              // pure. Fine is every number from 200 to 299
```

| Form | What goes out | A second, at first | Cut at |
|---|---|---|---|
| Standard | JSON, signed | 5 | Not cut |
| Slack | `text`, with `&`, `<` and `>` written as `&amp;`, `&lt;` and `&gt;`. So `<!channel>` in a title is only letters | 1 | Not cut |
| Discord | `content`, with `allowed_mentions: {"parse": []}`, to the address with `wait=true`. Without that Discord doesn't say when it didn't keep a message | 1, or slower if its answer says so | 2,000 signs |
| Teams | A card (*Adaptive Card*) to a workflow that starts when its address is called | 1 | 28 KB |

What is too long is cut at the end of a word, and only after it was looked through.

**The address that was looked at is the address that is connected to.** Two ways, and `where_to` is the same in both:

1. **`ureq` with a resolver of our own.** `Agent::with_parts(config, connector, resolver)` is public. The resolver is `ureq::unversioned::resolver::Resolver`; its `resolve(&self, uri, config, timeout)` gives back `ResolvedSocketAddrs`. The connector is a chain of `ureq`'s own parts, and `TcpConnector` connects to those addresses and looks nothing up again:
```rust
let config = Config::builder().proxy(None).max_redirects(0).max_idle_connections(0).https_only(goes == Goes::Internet && !anyway.open).tls_config(tls).build();   // `tls`: the Mac's own, as in stage 2
Agent::with_parts(config, ().chain(TcpConnector::default()).chain(NativeTlsConnector::default()), Checked { goes, anyway, names })
```
   Each of the three zeros is needed. `proxy(None)`: without it `ureq` takes a proxy from the environment, and then the proxy looks the name up and not we. `max_redirects(0)`: none is followed, and the answer comes back as it is. `max_idle_connections(0)`: no open connection is used a second time, so each one is looked up and checked once. The certificate is still checked against the name, not the address. All that is below `unversioned` may change, by its page only "in *minor* version bumps, not patch", so `ureq` is pinned exactly (stage 2 does that already).
2. **If that is gone some day: we connect, and `hyper` speaks.** `where_to`, then `tokio::net::TcpStream::connect(address)`, then `tokio-native-tls` (0.3.1, MIT) with the name for the certificate, then `hyper::client::conn::http1::handshake(TokioIo::new(stream))`. That part of `hyper` knows no names, no redirects and no proxy: "Connecting to a host, pooling connections, and the like are not handled at this level." `hyper` and `hyper-util` are in `Cargo.lock` already, through axum; `hyper` needs its feature `client`. `tokio-native-tls` would be new.

- [ ] **Step 1: Write the failing tests:**
```rust
every_change_is_told_once_and_in_order()                 // 500 changes, the receiver fails 40 times, the server is stopped hard 20 times
two_days_of_sleep_lose_nothing_and_flood_nobody()        // at the pace of its form, the oldest first
sixty_changes_in_a_minute_are_two_messages_in_a_chat()   // and sixty for a program; each change is in exactly one, also after a hard stop between the two
told_to_wait_it_waits_and_counts_no_failure()            // 429 with `Retry-After`: 30 seconds, an hour, nonsense
no_text_rings_anybody()                                  // everyone, here, a role, a person, a channel, a link with other words: in a title, a comment, a label, a name; for each form
a_text_too_long_is_cut_after_it_was_looked_through()     // a key that lies across the cut is taken out whole
a_team_a_project_or_a_view_hears_its_own_and_no_more()   // also when an issue comes in or leaves
every_kind_of_event_is_told_or_says_that_it_isnt()       from_and_to_are_kinds_without_words_and_names_with_them()
the_signature_is_the_one_in_the_standards_example()
private_addresses_need_a_tick_in_every_way_of_writing()  // and `http` needs its own; a tick for one address lets no other through. Without the tick these stay out: 127.1, 0x7f.1, ::ffff:10.0.0.1, fe80::, fc00::, 100.64.0.0/10, 169.254.1.1
where_clouds_hand_out_sign_ins_no_tick_helps()           // 169.254.169.254 and the few like it
a_name_that_is_public_first_and_127_0_0_1_then_never_gets_there()     // a name server of our own that gives the two answers in turn; a trap on 127.0.0.1 counts 0, and the connector writes down where it went
each_connection_is_looked_up_once_and_checked()          // also the second one to the same name, and the one after a failure
a_proxy_in_the_environment_isnt_used()                   // HTTPS_PROXY, ALL_PROXY
a_forward_is_a_failure_and_isnt_followed()               the_answer_is_never_kept()     // 1 MB of it, or one that never ends: 10 seconds, then gone
this_mac_means_this_mac_and_never_nonlinear_itself()
without_words_no_word_is_sent()                          // marker words in titles, comments, names of agents, projects and labels
three_days_of_failures_stop_it_and_tell_the_owner()      /* or as many as were set, or never */ gone_stops_it_at_once()
an_issue_in_the_trash_and_one_put_back_are_both_told()
no_address_or_secret_is_in_a_log_an_event_or_a_backup()
```
- [ ] **Step 2: Run them, implement, run again.** Expected: 23 passed. One thread of its own. Nothing else waits for it, and the server doesn't when it stops. **Commit:** `git commit -m "core, server: tell other programs what happened"`

### Task 8: The page for webhooks
**Files:** Create: `web/src/screens/connections/webhooks/`. Test: `web/tests/webhooks.spec.ts`

- [ ] **Step 1: Write the failing tests:** choosing "a program on this Mac" or "the internet"; what it is for, and "Tell a channel about this project" in a project's settings opens this page with that filled in; the ticks for what it tells; the example below the switch "Send the words too" changes as it is pressed and is built by the same code that sends; "Send a test" says in words what came back; one that stopped says why, since when, how many wait, and offers "Go on" and "Skip what waits"; the address is shown as its first letters after it was saved; how to check the signature stands there with a short example.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: add the page for webhooks"`

### Task 9: Import: the frame, CSV and GitHub
**Files:** Create: `crates/import/`, `crates/core/src/imports.rs`, `imports.sql`, `web/src/screens/import/`. Test: `crates/import/tests/{csv,github}.rs`, `crates/core/tests/imports.rs`, `web/tests/import.spec.ts`. **Interfaces, consumes:** `Raw` and the translating of 1c; asking GitHub (3, Task 3). **Produces:** table `imports(id, source, name, team_id, began_at, finished_at, report, taken_back_at)`, one row for each import, and two columns more in the two tables that 1c's Task 3 made for every source, `import_raw` (what came, whole) and `imported_ids` (which of theirs is which of ours): `import_id` in both, and in the second `event`, the event that made it, which taking an import back goes by. A file has no numbers that hold beyond it, so each file is a source of its own, by the number of its import (`csv:7`), and two files with the same numbers never meet. There are no others for this.
```rust
pub struct OnlyThese { pub search: Option<String>, pub labels: Vec<String>, pub closed: bool, pub since: Option<Date> }       // what a source can't narrow, its page doesn't offer. `search`: in that service's own words, such as Jira's JQL
pub enum OldWork { Archived, LikeTheRest, StaysThere }                                                                      // with a number of months, or none
pub trait Source { fn who(&self) -> Result<Who, ImportError>;  fn fetch(&self, only: &OnlyThese, raw: &dyn Raw, tell: &dyn Fn(Progress), stop: &Stop) -> Result<Fetched, ImportError>;
                   fn translate(&self, raw: &RawRecord) -> Result<Vec<Coming>, ImportError>; }
pub enum Coming { Issue(ComingIssue), Comment(ComingComment), Relation(..), Project(..), Label(..), File(..) }
Store::look_ahead(&self, import: i64) -> Result<Plan, CoreError>;     Store::bring_in(&self, ctx: &Ctx, import: i64) -> Result<Report, CoreError>;
Store::take_back(&self, ctx: &Ctx, import: i64) -> Result<TakenBack, CoreError>;       // what nobody touched since goes into the trash
```
- [ ] **Step 1: Write the failing tests:** a file as Linear, Jira and GitHub write it is known by its first line, and any other lets the owner say which column is what; commas, quotes, line breaks, a missing last line, a BOM, UTF-16 and 200,000 lines; dates in three ways of writing, and an unclear one (03/04) is asked about; Pivotal Tracker's and GitLab's tables are known by their first line, too, and a board that Trello saved (JSON) by its shape; looking ahead changes nothing; old work is counted and asked about, and `non next` never offers what came as archived; a part arrives below its issue, whichever comes first; if that one stays behind, it is a link, and a circle is cut and named; GitHub is narrowed by label and by open or closed; stopped hard at 50 moments and begun again, nothing is there twice; the same file a second time adds only what is new; numbers are kept if the team is empty and every number fits, else the old one stands in the issue as its alias, and the page says which of the two before the yes; people stay names, never crew; everything is outside text; an issue that somebody claimed, changed or wrote on isn't taken back and is listed; pull requests in GitHub's list of issues are left out; closed ones only if chosen; pictures are fetched only from the source's own addresses, at most 100 MB together unless the owner says more; one that couldn't be fetched is a link and stands in the report; nothing is offered by `non next` while an import runs.
- [ ] **Step 2: Run, implement, run.** Linear's GitHub importer leaves out when an issue was created. Ours keeps it. **Commit:** `git commit -m "import: bring in tables and GitHub issues, and take them back"`

### Task 10: Export

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 23, Step 5, puts all pages into the folder that is kept up to date, with a test that reads an export back.*

**Files:** Create: `crates/core/src/exports.rs`, `web/src/screens/export/`. Test: `crates/core/tests/exports.rs`, `web/tests/export.spec.ts`. **Interfaces, produces:** `Store::export(&self, ctx: &Ctx, what: &Export, to: &mut dyn Folder) -> Result<Exported, CoreError>`; `enum Export { List(Rows), Projects(Vec<i64>), Initiatives(Vec<i64>), Requests(TiedTo), People, Everything { files: bool }, KeptUpToDate { folder: FolderId, private: BTreeSet<i64> } }` (initiatives with 9a, requests with 9d, people with 9f); the files `READ ME.txt`, `issues.csv`, `comments.csv`, `projects.csv`, `history.csv`, `everything.jsonl`, `files/`.

**The columns of `issues.csv`,** a new one only ever at the end: number, team, title, text, status, its kind, type, priority, estimate, project, milestone, cycle, labels, owners, who has it, who made it, the one above, links, names of files; the days made, first begun, last finished (empty while it is open again), canceled, archived, due; how often it was opened again. `READ ME.txt` says what each means.

- [ ] **Step 1: Write the failing tests:** the counts of everything agree with the database, also what is archived, stuck or in the trash (marked); a title `=1+1`, `+`, `-`, `@`, a tab, a line break and their wide forms never begin a cell; a program that reads `everything.jsonl` by the text in `READ ME.txt` builds the same board; each time is written with its zone; it is written beside and then renamed, so nobody finds half a file; a full disk and a folder that vanished are said in words; the folder that is kept up to date changes at most once an hour, only if something changed, and only files that it made itself; a list exports what is on the screen, in that order, and the file's name says which list, how many and of which day; an issue that was done, opened again and done once more has the right days and a 1; a private team is in the folder only with its tick; what somebody types into a file there is written over, and the page says so before; an issue as PDF has full dates, not "2 days ago"; no key and no path of this Mac is in any file; the owner's yes names how many issues go where.
- [ ] **Step 2: Run, implement, run.** Google Sheets, Airbyte and Excel read the folder that is kept up to date. The page says how, in three sentences each. For Google: this Mac only writes the files, and it takes Google's own app to bring them there. **Commit:** `git commit -m "core, web: save any list or everything as files"`

### Task 10b: Core: the look-through
**Waits for:** [9i](2026-12-29-stage-9i-what-other-apps-do-well.md)'s Task 6, which builds the half about keys: `look_through/{mod,forms}.rs` with `keys_only`, `crates/core/key-forms/` (the list of forms, with its license) and `not_a_key`. It takes its list by Steps 1 and 2 here, and they aren't done twice. **Files:** Create: `crates/core/src/look_through/own_words.rs`, `crates/core/src/going.rs`. Modify: `look_through/mod.rs`. Test: `crates/core/tests/look_through.rs`, `crates/core/tests/look_through_table.txt`. **Interfaces, produces:**
```rust
pub enum Kind { /* from 9i's Task 6: */ Key, Password, /* new: */ Address, Folder, OtherWork, Crew, OwnWord }
pub struct Found { pub from: usize, pub to: usize, pub kind: Kind, pub why: String }                 // `why` never has the found text in it
pub enum Thing { Issue(i64), Project(i64), Page(i64), File(i64), Canvas(i64), Room(i64), Chat(i64), Guide(i64), Report(i64), View(i64), Dashboard(i64), Goal(i64) }  // what can be given out. 9f shares the same. The last five come with 9c, 9b, 4, 9b and 6; each of them says there what goes along. 9f adds `Repository`, `Agent` and `Mine`, a part of one's own profile. None of the three can be sent as a copy
pub struct Going { pub things: BTreeSet<Thing>, pub to: Option<i64> }                                // what goes along; `to`: a log of 9f. "Other work" is what not everybody who gets this may see
Store::own_words(&self, going: &Going) -> Result<OwnWords, CoreError>;                               // folders, crew, names and titles, and marks of the sentences of everything else
pub fn look_through(text: &str, own: &OwnWords) -> Vec<Found>;                                       // pure
pub fn black_out(text: &str, found: &[Found], let_through: &[Mark]) -> String;                       // pure
pub struct Looked { pub text: String, pub found: Vec<Found>, pub cant_read: Vec<String>, pub sha: String }
```
**The forms** come from a list that others keep, not from our heads: the rules of gitleaks (MIT), a file of patterns with a name for each. It is "feature complete" by its own page and only gets security patches, so its successor is looked at in Step 1. The patterns are for a program without look-around, and so is `regex`. To them come: a private key in its usual frame, also when its end is missing; `password`, `secret`, `token` and the like with something behind them; a long word that looks like chance beside such a word; a sign-in in a link, before the `@` or behind the `?`.

**This Mac's own words:** a folder is every path that begins at the disk, at `~` or at a folder that Nonlinear knows. *Other work* is a name or title of something that doesn't go along, as it is written there, and any run of 12 words that stands word for word in a text that doesn't. So it notices a pasted paragraph, and not one that was told in other words. *Own words* is a list of the owner's, "Never send these", in Settings > General. Issue numbers stay: nobody can open them.

- [ ] **Step 1: Look at the lists of forms there are,** with license and the date of their last change, and take one. How many of its patterns does `regex` read? Those it can't are named and written anew.
- [ ] **Step 2: Write the table as a file,** one line for each case: the text, and what has to come out. **No line has a real key, also not an old one, nor anything that GitHub's own search for keys would stop.** The test puts such a text together while it runs, from the beginning that the service's page names and letters by chance. At least these:

| What stands there | What goes out |
|---|---|
| `password = ` and 12 letters by chance; the same with `:`, in quotes, in JSON, in a line of a shell | the words before it, then [taken out: a password] |
| "The password is on the sticky note" | unchanged |
| A key of each service on the list, alone, in a sentence, at the end of a line | [taken out: a key] |
| The same key broken over two lines, with an unseen letter inside, in capitals where that is allowed | the same |
| A private key in its frame; only its first five lines | the same, to the end of what is there |
| `https://person-a:` and a password and `@example.com`; a link with `?token=` | the link without that part |
| A commit of 40 signs; an ID with dashes; a picture as text | unchanged. If one stands right behind "token" or "secret": taken out |
| `person-a@example.com`, also as `mailto:` and as "person-a (at) example (dot) com" | [taken out: a mail address] |
| `git@example.com:team/project.git` | unchanged but for the name of the project, if it doesn't go along |
| `/Users/person-a/work/tst`, `~/work/tst`, also with a space in it, plain or with a backslash before it | [taken out: a folder]. What comes after a folder of this project stays: `src/main.rs` |
| The title of an issue that doesn't go along, in capitals, over two lines | [taken out: from another project] |
| A project that is called like an ordinary word, such as "Home" | only where it is written just so. It is shown as "maybe" |
| 11 and 12 words in a row out of a page that isn't shared | 11: unchanged. 12: [taken out: from another page] |
| "Agent one" as the writer, and inside a text | "an agent of person-a" |
| A word of the owner's list, with other capitals and accents | [taken out: a word of yours] |
| Any of these in a title, a name of a file, a label, a cell of a table, a comment in code, the text below a picture | as above |

- [ ] **Step 3: Write the other failing tests:** two findings that lie over each other come out as one; what was blacked out is nowhere in the result, also not in `why`, a log, an event or an error; a finding that is let through is let through at that place and for that text only; "Let all through" says how many keys are among them; with the look-through switched off nothing is held, and the page says so; the result looked through again has no finding; what it finds in the words of a webhook is taken out and the rest goes; a file of text is looked through, and a picture, film, PDF or archive is on the list `cant_read`; random texts of 1 MB, and one made to be slow, take under a second (the page of `regex` says that going through all matches can take longer than one search, so the time is measured); a list of 200 harmless texts (issues, notes, code, logs, made up) has at most 4 false findings, and the page says how to take one back.
- [ ] **Step 4: Run, implement, run.** The page and the plan say what it can't: it knows forms and this Mac's words, not meaning. **Commit:** `git commit -m "core: look through a text before it leaves"`

### Task 10c: "Send a copy"
**Files:** Create: `crates/core/src/copies.rs`, `crates/import/src/copy.rs`, `web/src/screens/copy/`, `docs/api/copy-file.md` (the form, for others). Modify: `desk.rs` (`pick_file`, stage 12's Task 5, or built here), `copies.sql`, a file of its own (`imports.source` gets `copy`), `chats.rs`, `web/src/screens/{project,issue,docs,chats}/`. Test: `crates/core/tests/copies.rs`, `crates/import/tests/copy.rs`, `web/tests/copy.spec.ts`. **Waits for:** Tasks 9, 10 and 10b; the lock also for question 7. **Interfaces, consumes:** `Going`, `look_through`, `Source`, `look_ahead`, `bring_in`, `take_back`. **Produces:** `WindowOp::{CopyPreview(Going), SaveCopy { sha }, PickCopy, OpenCopy { picked: u32, words: String }, DropCopy { picked: u32 }}`; `enum Coming` gets `Page(ComingPage)` (the same as in 9h's Task 35: whichever comes first makes it), `Canvas`, `Chat`, `Decision`.

**The form of the file.** The name is `Nonlinear copy 2026-12-27.nlcopy`, with no title in it. **With the words** it is an `age` file on the outside, version 1, with one passphrase. **Without a lock** it is the same lines, open. The person chooses that on the page, for each copy. Before the yes to question 7 there is only the second, and nothing that `age` made leaves the Mac. Beside the first stands: "The part that locks is a beta. Nobody from outside has examined it." Beside the second: "Whoever gets hold of this file can read it." Whoever opens a file is told which of the two it was. Inside it is text, one line of JSON for each thing, with the same words as `everything.jsonl` (Task 10):
```
{"nonlinear_copy":1,"what":"project","name":"…","from":"person-a","made_at":"2026-12-27T16:10:00+01:00","things":412,"files":7,"taken_out":3}
{"thing":"issue","n":1,"was":"TST-12","title":"…", …}
{"thing":"file","n":409,"of":1,"name":"plan.pdf","size":2411008,"sha256":"…"}
{"piece":"…"}                                    base64, 1 MB at most, right behind their file
{"end":true,"lines":431,"sha256":"…"}
```
The last line has the SHA-256 of everything before it. In an open file that is what finds a damaged one, also where the changed letter still makes a good line. **It says nothing about who made the file:** whoever changes an open copy on purpose can count it anew. So the page says of an open one: "Nobody can tell whether it was changed on the way." A locked one can't be changed without the words, but whoever has the words can.

No folders, no paths, no links to files, nothing packed. So nothing can be unpacked to a wrong place, and nothing can grow. It is a third bigger than it could be, and that is the price. A reader passes over a thing that it doesn't know and says so. With another number behind `nonlinear_copy` it says "This copy was made by a newer Nonlinear".

**The words.** Six out of a list of 2,048 short English words, by chance, chosen by Nonlinear. "My own words" is there, too, folded. That is 66 bits; `age` makes every try slow on top of that. `age`'s own program suggests ten words of the same kind. Six can be said on the phone, and a file is no door that stands open for years. They are shown once, big, with "Tell them these words on the phone. Don't send them with the file". They are in no log, event, backup or name. Capitals, spaces and dashes don't matter when they are typed.

**When it is opened.** Pick a file or drop it on the window, type the words, and see: "It says it is a copy from person-a. Nobody has checked that." Then what is in it, counted, and into which team it should go. Until "Bring it in" nothing is saved but the file in a folder of ours that only this account can read, and that folder is emptied afterwards. **It is outside text, and nothing in it runs:** HTML and SVG as in 1a, a canvas's screens as pictures and their source as a file, no address in it is asked for anything, files have the Mac's mark for downloads. *Decisions* come as a page, "Decisions that came with this copy", and not into the shared brain by themselves, because every agent reads that before starting: "Take it over" does that, for one or for all. Its issues aren't offered by `non next` until the owner presses "My agents may take these", or chose at the import that it is always so. *A chat* can be looked at. "Go on from here" makes a new one on an account that is picked, which only talks (12a) at first and says that its beginning is by somebody else. It can also work in a project, as in 9f.

- [ ] **Step 1: Try:** does a file that `age` (the package) made open in another program of the same format, and the other way round? With which of the package's features switched off? How long does opening take on the slowest Mac that we support, and from which slowness on (`set_max_work_factor`) should it ask first, so that our own files never do? Its page warns that high values "can allow attempted decryption of a malicious file that takes hours and tens of GiB of RAM". The word list: its file in the format's own program is under a BSD license and says that it is the list of BIP39. Is that enough to ship it? What does `cargo deny check` say? Has somebody examined `age` by then?
- [ ] **Step 2: Draw,** light and dark, and get the owner's yes: "Send a copy…" in the menu of a project, a page and a chat; what goes along and what doesn't; the text with what was taken out, and with nothing found; the files that nobody looked into; the choice "With six words" or "Without a lock", each with its sentence; the six words; opening: words, wrong words, "Open it anyway", what is in it, "Take it over" at the decisions, brought in; the head of a thing that came as a copy; "This copy is damaged", "made by a newer Nonlinear".
- [ ] **Step 3: Write the failing tests:**
```rust
a_copy_comes_out_as_it_went_in()                        // each kind, with files of 0 bytes, 1 byte and 200 MB; compared field by field
no_word_of_it_can_be_read_in_the_file_or_its_name()     // marker words, in every way of writing them
what_was_shown_is_what_is_in_it()                       // something changed meanwhile: shown anew
what_was_taken_out_is_nowhere_in_it()                   // the table of Task 10b once more, through the whole way
the_other_side_gets_things_of_its_own()                 // own numbers, "was TST-12" as words and no alias, no link back, own dates kept beside
the_same_copy_twice_asks_first()                        // and a newer copy of the same thing comes as a second thing
wrong_words_say_so_and_cost_a_second()                  // and can't be told from a damaged file, so the sentence names both
one_changed_byte_anywhere_brings_nothing_in()           // also a cut end, a swapped piece, a missing last line; in an open one also a letter in a title
an_open_copy_that_was_changed_and_counted_anew_opens_and_makes_no_promise()       // its page has the sentence that nobody can tell, before and after it is brought in
a_file_that_asks_for_much_work_asks_first()             // before the words are even tried: "Opening it takes about 4 minutes and 8 GB of memory", and "Open it anyway"
a_huge_and_an_endless_one_ask_first()                   // over 2 GB or 50,000 things: "Open it anyway" goes on, and stops only when the disk has less than 1 GB left; a line that isn't in the form is "damaged"
a_path_in_a_name_is_only_a_name()                       // `../`, `/`, a drive's letter, unseen letters, 5,000 signs
nothing_in_it_runs_or_is_fetched()                      // HTML, SVG, a screen, a link that loads, a page with a script; a trap server counts 0
it_is_outside_text_everywhere()                         // view, brief, search, MCP; its orders for agents are quoted
its_decisions_are_in_no_brief_before_a_press()          its_issues_arent_offered_before_the_press()
taken_back_it_leaves_what_somebody_changed()            // Task 9's rule
both_sides_without_internet()                           // no address is called by either
a_full_disk_and_a_hard_stop_leave_no_open_text_behind() // the folder for opening is emptied at the next start
the_words_are_in_no_log_event_or_backup()
only_the_window_can_send_or_open_one()                  // no agent, app or `non`, unless the owner ticked it for an agent
without_the_yes_nothing_is_locked_with_it()             // the choice isn't there, and the page says why
an_open_copy_says_so_on_both_sides_and_passes_every_test_above_but_the_one_on_reading()
```
- [ ] **Step 4: Run, implement, run.** Expected: 23 passed. **Then an attack of its own,** by a fresh agent, before it is switched on: with files made to do harm, and with chats that hide a made-up secret. Task 16 repeats it with the rest. **Commit:** `git commit -m "core, import, web: send a project, a page or a chat as one locked file"`

### Task 10d: "Send…" at a small thing
**Files:** Create: `crates/core/src/small_things.rs`. Modify: `setup_file.rs` (stage 13, Task 10; whoever comes first builds it), `crew.rs`, `views_saved.rs`, `templates.rs`, `rules.rs`, `dashboards.rs`, and "Send…" on their pages. Test: `crates/core/tests/small_things.rs`. **Waits for:** Task 10b, and each kind for its own stage.

**One form of file for all of them,** that of a setup: `.nonlinear-setup`, with one thing in it or many. Opening it, also out of a pack of stage 14 or with a way of working (6d) in it, leads to the same sheet: what it would do, shown whole, with nothing ticked. No kind gets a form of its own. A kind says two things, `can_stand_in_a_file(kind)` and what must never be in it, and a new one doesn't compile until it has.

| Kind | In the file | Never | When it arrives |
|---|---|---|---|
| An agent | Name, picture, the rules for this agent, jobs, what it is good at | Account, key, plan, what it may do, its chats and facts | As somebody new, without an account, until the owner picks one |
| A saved view, a dashboard | Its question and its form | Names of teams, projects and people that the sender didn't tick: they become "pick one" | As one's own |
| A template, a rule, own fields, statuses, labels | Their text | The same | In the team that is picked. A name that is there already asks |
| An automation | When, if, what | The same | **Switched off,** whatever the file says |
| A skill (the plan for tools) | Its folder of text | A program, unless it was ticked and shown | As that plan has it for a skill from a folder |
| A look (stage 4, Task 6) | Its one line of text | A font of one's own. The page says: "This look uses a font that you don't have. The usual one stands in its place" | As a look to try first |

- [ ] **Step 1: Write the failing tests:** `every_kind_says_whether_it_can_stand_in_a_file`; `there_and_back_is_the_same_thing`, for each kind; `nothing_private_is_in_it` (marker words, and the look-through of Task 10b); `an_agent_arrives_without_account_key_or_rights`; `an_automation_arrives_switched_off`; `nothing_is_ticked_and_all_of_it_is_shown`; `what_it_cant_find_here_asks_and_isnt_made_up`; `one_of_a_kind_that_this_version_doesnt_know_is_named_and_the_rest_works`; `sent_by_a_person_or_opened_from_a_file_is_the_same` (9f's mail can carry it).
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. **Commit:** `git commit -m "core, web: send one view, agent or template as a file"`

### Task 10e: A calendar address
**Files:** Create: `crates/server/src/api/calendar.rs`. Modify: `auth.rs`, `apps.rs`, `web/src/screens/connections/`. Test: `crates/server/tests/calendar.rs`. **Waits for:** Task 4 and 9a's Task 17, which has the file that one saves by hand. **Interfaces, consumes:** its `CalendarDay`, its ticks and `calendar_file`. This task only adds an address at which the same text is always the one of now.

The address is `http://127.0.0.1:<port>/calendar/<32 random bytes>.ics`. **It is the one place where a key stands in an address.** It is an app of the kind `calendar`, so it has teams, stands under "Other apps and mail" and "Who can get in" (9f), and is taken back like every other key. No page in a browser gets it (`judge`).

- [ ] **Step 1: Write the failing tests:**
```rust
it_is_the_file_of_now()                            // moved, renamed and in the trash since: the next visit has it, and nothing is there twice
only_what_was_ticked_and_only_the_ticked_teams()   // marker words, also in the names of teams, projects and cycles
the_word_opens_this_list_and_nothing_else()        // not the API, not with a path behind it; and no other key opens this
ended_it_says_the_same_as_a_made_up_word()         // also after an old backup
the_word_is_in_no_log_event_or_error()
nothing_new_is_said_shortly()                      // `If-None-Match`: 304. A program that asks each second is slowed down as in Task 4
```
- [ ] **Step 2: Run, implement, run.** Expected: 6 passed. A calendar on the web gets the saved file, or the door of Task 15b. **Commit:** `git commit -m "core, server: let a calendar program follow the cycles"`

### Task 11: The browser button
**Files:** Create: `crates/app/src/from_browser.rs`, `extensions/{bookmark,browser}/`. Modify: `scripts/build-app.sh` (the name of the link in the app's description), `crates/app/tests/{rules,tries}.rs`. Test: `crates/app/src/from_browser_tests.rs`. **Interfaces, consumes:** the small window "New issue" of stage 4, Task 16. **Produces:** `nonlinear://new?title=&page=&text=&team=&project=&labels=&priority=&estimate=&template=`; `fn read(link: &str) -> Result<FromBrowser, NotOurs>`, pure, with `enum FromBrowser { New(..) }`, which gets `Issue` in Task 12, `Pull` in 9c and `AddOn` in stage 14; `fn make(like: &LinkFor) -> String`, its other half.

**The last six only propose.** The window fills in five of them and marks each, and nothing is changed before "Create" is pressed. So 9b's rule that nothing from outside sets a project holds. A template can bring an owner and parts, so the window only names it, "This link suggests the form 'Bug'", and fills it in when its name is pressed: the person chooses it and not the text (9a's `an_outside_text_cant_choose_a_template`). No link has an owner or a status.

- [ ] **Step 1: Write the failing tests:** only `new` with these words, each once, is read, and an address whose first word `read` doesn't know does nothing at all; a space is `+` or `%20`; a word that `read` doesn't know, and a team, project or label that isn't here, is left out and named in the window, and the rest is filled in; an issue, a template and a project each have a command that copies such a link, and `read` reads it back the same; the bookmark can hold a project, so each can have a button; if an issue here is about this `page` already (Task 4's `same_page`), it stands on top with "Open it", and nothing of this gets back to the page; 10,000 characters at most, control characters and those that turn the direction of writing are taken out; `page` must be `http` or `https` and is shown whole, with its host in bold; the window opens over what was there, takes no key press meant for the page before (half a second of patience), and never presses anything itself; a second link while it is open changes nothing; ten in a minute ask "Go on taking links from your browser?", with "Don't ask again"; a draft that was begun is never overwritten; on GitHub the button takes the number from the address and the title from the window's own title, never from the inside of the page, so a new look of GitHub breaks nothing, and Nonlinear links the pull request or issue as in stage 3; the extension asks for `activeTab` and `scripting` only, reads a page only when it is pressed, and speaks to nobody.
- [ ] **Step 2: Run, implement, run.** The extension is a folder that one loads by hand, with a page that shows how, for Chrome and Firefox. Firefox only keeps extensions that Mozilla has signed. Mozilla's pages name no fee and don't say that there is none, and it needs an account there. So sending it needs the owner's yes; until then Firefox has the bookmark. **Commit:** `git commit -m "app: make an issue from a page in the browser"`

### Task 12: The editor, and notes in the code
**Files:** Create: `extensions/{vscode,nvim}/`, `crates/non/src/{here,todos}.rs`. Modify: `args.rs`, `help.txt`, `crates/app/src/from_browser.rs` (Task 11). Test: `crates/non/tests/{here,todos}.rs`, `extensions/vscode/test/`, `crates/app/src/from_browser_tests.rs`. **Interfaces, produces:** `non here [--json]`: the issue of this branch, worktree or claim, without any identity; `non todos [folder] [--file N,N [--mark]]`; a link `nonlinear://issue/TST-12`, which only opens that issue (`FromBrowser::Issue`, read in the one place of Task 11; if that isn't there yet, it is made here).

- [ ] **Step 1: Write the failing tests:** the issue is found by the claim in this worktree, then by the branch's name, and with two in the name the first that exists; a branch named `; rm -rf`, `$(…)` or `--help` is only a name; without Nonlinear the editor says one quiet line and tries again after a minute, and on a branch without an issue one line, "No issue on this branch", with "Look for one"; one command copies `Fixes TST-12`; the path of `non` can't come from a folder's settings, also not in a folder that is trusted; the panel shows title, state, "Done means", the last handoff and open questions, and marks outside text; a press opens Nonlinear, and nothing is changed from the editor. `todos`: finds `TODO`, `FIXME` and `HACK` in comments, leaves out what git ignores and what the design hides; one that was filed is known again after its line moved; `--file` takes 20 at once at first (a setting), needs an identity, and goes through `create` with its search for likely ones; the issue has file and line. `--mark` writes the number into the note, `TODO(TST-12):`: never without that word, shown first, left uncommitted, and found by its number from then on. A note whose issue is done, and an open issue whose note is gone, stand in two lists, and nothing is closed by itself.
- [ ] **Step 2: Run, implement, run.** `code --install-extension` takes the finished file, so no store is needed. **Commit:** `git commit -m "non, extensions: show the issue of this branch, and file notes from the code"`

### Task 13: Jira, Asana and Shortcut
**Files:** Create: `crates/import/src/{jira,asana,shortcut}.rs`, `docs/notes/import-<source>.md` for each. Test: beside each, with invented records in the exact form of the service's documentation

One source is one branch, with its own reviewer. **None is begun before question 2 names it.** CSV covers the others until then.

- [ ] **Step 1:** Read the service's own page on its API and its limits, and write down what has no place in Nonlinear.
- [ ] **Step 2: Write the failing tests:** pages, limits and breaks as in 1c; Jira's own text form to Markdown and what is lost by it, listed; an epic becomes a project; a type becomes a type if the team has it, else a label; blocked and blocking the right way round; people as names; Asana's "done or not" becomes To do or Done; parts stand below their issue (Task 9); Shortcut's small tasks become lines of "Done means", and its outside tickets links; Jira can be narrowed by a search in its own words; each field that has no place is kept and named in the report.
- [ ] **Step 3: Implement.** If the owner has an account: one real run with a small project, and counts on both sides. If not, the page says that nobody tried it. **Commit:** `git commit -m "import: bring in work from <source>"`

### Task 13b: In step with another tracker
**Files:** Create: `crates/server/src/services/in_step/<name>.rs`, a page "Other trackers" for each team. Modify: stage 3's `github_issues.rs`, whose part that compares both sides becomes one for any service (`Sync { Off, TakeWhatIsNew, BothWays }`). Test: `crates/core/tests/in_step.rs`, `crates/server/tests/in_step.rs`. **Waits for:** stage 3, Task 8, and Task 13. Linear first, because 1c can read it already; each further service is a branch of its own.

- [ ] **Step 1:** Read the service's page on its API and its rules. Only if it says that it can suspend or close an account for programs that write, or if that isn't clear, the choice "Both ways" gets one sentence when it is picked, and "Read it at <Company>".
- [ ] **Step 2: Write the failing tests:** those of stage 3's Task 8 with a stand-in for this service (one side changed, both changed, sent once, nothing comes back as new); "Off" at first and nothing goes out; a claim here shows there as its owner or status, if that is ticked; somebody there takes an issue that an agent has here: both are told, and nobody loses it; the numbers of both are kept; switched off, both sides stay as they are. Four more, each with one sentence at the issue: a status there without a partner here moves nothing; a change that the other side refuses stays here; one that is gone there stays here; one that was moved into the team here isn't made there unless that is ticked. If both use the same letters for a team, the page says before the yes that "Fixes TST-12" can mean either.
- [ ] **Step 3: Run, implement, run.** **Commit:** `git commit -m "server, web: keep a team in step with another tracker"`

### Task 14: gone
Outside tools for agents are parts A and B of [Tools and skills](2026-12-27-tools-and-skills.md). Its table is `outside_tools`, and it has all that stood here. The number stays free, so that no other task changes its own.

### Task 15: Named services, one by one
**Files:** for each: `crates/server/src/services/<name>.rs`, with the first of them `services.sql` with the table `connections(id, service, name, settings, state, looked_at, up_to, writes_back)` (a later one that needs a column more brings a file of its own, because one that was merged is never changed), `web/src/screens/connections/services/<name>.tsx`, `docs/notes/service-<name>.md`

**Whether agents may sign in for you** when an account here was signed out is a choice at each account. [More AI programs](2026-12-27-more-ai-programs.md), Task 3b, has it.

**One service is one branch, and begins with the owner's word.** What each can be without a door, from Linear's pages and the services' own, read on 2026-12-26:

| Service | What Linear's does | Ours | Needs |
|---|---|---|---|
| GitHub, a company's own | Pull requests; issues only for the kind that GitHub hosts | A task of its own: 15c | Such a GitHub |
| GitLab | Merge requests move issues, a link back | Asked every minute, also a server of one's own ("Use it anyway", Task 7). The states of stage 3; "clean" comes from its pipelines and approvals, and is "not known" where the project asks for neither. No link back unless it is switched on, and then under the name of whoever made the key. Its issues come as a table (Task 9) | A key with the right `read_api` |
| Origin | Pull requests move issues | **Not yet:** an early beta, by its own words. One that is only mirrored there has its pull requests at GitHub, so stage 3 has it. Later through its own program `origin`, as we go through `gh` | An account |
| Slack | Issues from messages, threads in step, notices, a bot | First: notices, through an incoming webhook, also one for each project. Then: requests from a message, where our side opens the line (Socket Mode), by `add_request` (9d), and never an issue by itself. A channel made for each project, and asking there: 9h | A free workspace takes 10 apps |
| Discord | Issue, search, a day's summary | Notices through a webhook; the rest needs a bot with an open line | A server of one's own |
| Microsoft Teams | A bot; not for private accounts | Notices only, through a workflow (Task 7) | A company account |
| Sentry | Issue from an error, resolved together, opened again | Asked every 5 minutes; "Make an issue"; writing back is a switch. An error that comes back after its issue was done does what was set, and names the version of the program in which it came back. Past the day's number of issues there is one line, "23 more today" | Its cloud, a key |
| Jira | Keeps issues and projects in step, one way or both; numbers drift apart | Import only (Task 13), and links with state | An account |
| Figma | Issues made from inside Figma by a plugin; designs shown in issues | A link with its title. A design inside a page is stage 7. No plugin: it would need a way in | An account |
| Notion | Shows issues inside Notion, nothing the other way | A link to the page with its title | An account |
| Google Sheets, Airbyte | Sheets filled each hour; all tables for a data store | The folder of Task 10 | Nothing |
| Zapier | Triggers and actions | Triggers only, and only on Zapier's paid plans | Costs money |
| Zendesk, Intercom, Front, Salesforce | Issue from a customer's message, a note back when it is done | After 9d has customers, and only with somebody who has an account. Each ends in 9d's `add_request`, and what it knows of a company in 9d's `customers/who.rs`. Notes among the support people never come along | Costs money |
| Gong | Makes issues from recorded calls by itself | Not planned: calls of customers go through a company we know nothing of. The owner can drop notes of a talk into the chat (6a) | Costs money |

- [ ] **Step 1:** Read its documentation: signing in, limits, prices. Write one page: what it can read, what it could write, what is sent, what it costs. **(owner)** Say yes to that page.
- [ ] **Step 2: Write the failing tests** against a stand-in made from its documentation: only addresses from its list; limits kept, also after a sleep; a key that stopped working is said once, in words, and nothing else of Nonlinear suffers; its text is outside text; the same thing twice makes one link; an issue that is closed as a duplicate hands its links from outside to the one that stays, and a note back goes out when that one is done; switched off, it is silent from that moment, and its key is gone from the Keychain.
- [ ] **Step 3: Implement, then one try with the real account,** or the line that nobody tried it. **Commit:** `git commit -m "server, web: connect <service>"`

### Task 15b: Reachable from the internet, if the owner wants that
**Files:** Create: `crates/server/src/outside_door/`, `docs/security/outside-door.md`. Modify: `listen.rs`, `auth.rs`, `web/src/screens/security/`. Test: `crates/server/tests/outside_door.rs`. **Waits for:** Task 4, and the second address that stage 2 gets for a phone in one's own network, if that is built.

The owner brings the address: a tunnel or a server of their own. Nonlinear names what it needs and rents nothing. The door is a listener of its own, apart from the window's, and it has only what is ticked: the API for one key, `non mcp` over HTTP for one web app, or messages from one service.

**Nothing goes over the internet in readable form.** A key that is sent openly belongs to everybody on the way. So:
- The listener takes calls on 127.0.0.1 only, where the end of a tunnel on this Mac is. For a server of the owner's elsewhere it speaks TLS itself, with a certificate that this server is told to expect.
- The owner types the public address, and only `https` is taken. **Before the door opens, Nonlinear calls that address from this Mac:** the certificate has to be valid for the name, and the answer has to be a word that the door made up a moment ago, so it is really this door. Then it calls the same name with `http`. An answer from the door there, or anything but a refusal or a redirect to `https`, means that it also works openly, and the door stays shut, with the reason.
- The same two calls once a day and after each restart. If one fails, the door closes and the owner is told.
- As everywhere, the owner can say "Open it anyway", for this address. The sentence: "Everybody on the way can read the key and all that is sent." Then it stands on the page for as long as it is so. For the messages of a service that signs them and holds no key of ours this matters less, and the page says that.

- [ ] **Step 1: The threat model first,** as in Task 1. Then draw it, with its sentence, and with what is open right now in sight all the time.
- [ ] **Step 2: Write the failing tests:** off at first, and then nothing listens; what isn't ticked isn't there, with the same answer as for a wrong key; the window, the pane, agents' keys and phones can never come through it; each key is for this door alone, with its reach; a service's message counts only with its signature (`check` in `sign.rs`: 5 minutes of leeway, each id once, compared in constant time), is outside text, and starts nothing but an automation that is ticked at this very service (Task 4); wrong keys are slowed down and counted; `an_address_without_encryption_is_refused`, `a_wrong_or_expired_certificate_too`, `an_address_that_also_answers_openly_keeps_the_door_shut`, `another_door_at_that_address_isnt_taken_for_ours`, `a_certificate_that_ends_later_closes_it`, and with "Open it anyway" the page says so; "Close it" ends open lines at once; a restart opens only what was open.
- [ ] **Step 3: Run, implement, run. Then an attack of its own and a yes of its own.** **Commit:** `git commit -m "server, web: let the owner open a door for chosen programs"`

### Task 15c: A company's own GitHub
**Files:** Create: `hosts.sql`. Modify: `crates/server/src/gh.rs`, stage 3's `github/{queue,look}.rs` and its list of people, `crates/core/src/pulls.rs`, `crates/wire/src/merge.rs`, `crates/non/src/merge.rs`, `web/src/screens/connections/`. Test: `crates/server/tests/github_hosts.rs`, `crates/non/tests/merge.rs`, with stage 3's stand-in at two names. **Waits for:** stage 3, and a repository at such a server. **Interfaces, produces:** `repos.host`, `github.com` for all that are there; `gh::ask(host: &Host, ..)`; `hosts.merges_async`, found out at the first merge there; `ask_to_merge` takes `by: MergeBy`, `enum MergeBy { Async, Older }`. A `Host` comes only from the table of those that the owner added, looked at as an address of a webhook is (Task 7). Stage 3 writes `--hostname github.com` into each call; from here on it is the repository's host.

- [ ] **Step 1: Write the failing tests:** `a_call_goes_to_the_host_of_its_repository_and_to_no_other` (two hosts, the same owner and name at both); `a_host_that_nobody_added_is_never_called`, also not out of a link in a text; `each_host_has_its_own_points` (one is used up, the other goes on; one that names no limit is asked at the usual pace); `the_same_name_elsewhere_is_somebody_else` ("People you trust" has the host in it); `what_an_old_server_doesnt_know_is_not_known` (no merge queue, a missing field: never "clean"); `without_merge_async_the_older_call_merges_there`, with the same `sha`, because such a server has no chains either; `links_branches_and_words_name_the_right_one`; `not_signed_in_there_says_the_line_for_terminal`; `taken_away_its_pull_requests_stay_as_they_were`.
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. Issues in step (stage 3, Task 8) may work there too. Nobody has tried it, and the page says so. **Commit:** `git commit -m "core, server: work with a company's own GitHub"`

### Task 16: The attack, and the proof
**Files:** Create: `docs/notes/stage-9e-results.md`, a failing test for each finding. Modify: `docs/security/connections.md`

- [ ] **Step 1:** The seven points of "It works when", with numbers.
- [ ] **Step 2: A fresh agent,** who built nothing here, gets the code, a running test copy and the table "The attacks first". The job: read a word of a team without the right to; reach something in a made-up home network through a webhook; act as the owner with an app's key; make an issue from a web page without a press; make an import run something; make the Mac slow. Also: get a made-up secret past the look-through into a copy, and make a copy that does something when it is opened. Attacks that run, not opinions. Only against the copies on this Mac.
- [ ] **Step 3:** The same by an agent of another model family. Each finding gets a failing test, then its repair, then the same attack again.
- [ ] **Step 4:** Set the rows marked 9e in `docs/linear-parity.md`, each with its pull request, and with "not tried" where that is so. **Commit:** `git commit -m "docs: record what stage 9e does and what the attack found"`

## What this plan leaves for later

People with keys of their own, and sharing a thing that stays live (9f). Opening a copy by pressing on the file in the Finder. A copy for somebody who has no Nonlinear: that is Task 10's folder, or 9d's page. Tools from others that show inside Nonlinear. An issue out of a frame in Figma. Sending the log of 9f to another program as it is written.

## Read for this plan, on 2026-12-26

- **Linear's pages:** API and Webhooks; Security & Access; MCP server; MCP connectors; Third-Party App Approvals; Exporting Data; Import Guide; the importers for GitHub Issues, Jira, Asana, Shortcut and Linear; Slack, Discord, Microsoft Teams, GitLab, Origin, Sentry, Airbyte, Google Sheets, Zapier, Notion, Salesforce; Figma, Zendesk, Intercom, Front, Gong, Jira, GitHub (the part on company versions); Automations; `linear.app/developers/{webhooks,graphql}`; the integrations page; the readme of its command-line importer (GitHub, and files of Jira, Asana, Shortcut, Pivotal Tracker, Trello, GitLab and Linear).
- **Others:** the Standard Webhooks text (`github.com/standard-webhooks/standard-webhooks`); the MCP text of 2026-07-28 on signing in (programs started on the same computer take their key from their surroundings, not from a sign-in page); Slack's Socket Mode; Slack's limits of free workspaces; OWASP on formulas in tables; VS Code on publishing and on installing from a file; Chrome's page on registering (a one-time fee); Mozilla on signing; Zapier's prices; the page of ureq's resolver. On 2026-12-27 the source of `ureq` 3.6.0, which `Cargo.lock` has: `agent.rs` (`with_parts`), `run.rs` (`connect`), `pool.rs`, `config.rs`, `unversioned/{mod,resolver}.rs`, `unversioned/transport/{mod,tcp}.rs`, `tls/native_tls.rs`; that of `hyper` 1.13.1 (`client/conn/`); `crates.io/crates/tokio-native-tls`. `ureq` 3.6.1 came out on 2026-12-26 and wasn't read. Nothing of it was tried.
- **For Tasks 10b and 10c, on 2026-12-27.** These pages were read through a tool that sums up, so read them again before building: RFC 9180, part 9.5 (`www.rfc-editor.org/rfc/rfc9180.txt`); the package `age` 0.13.0 (`docs.rs/age/latest/age/`, its pages on `scrypt`, and `crates.io/crates/age`); the format (`github.com/C2SP/C2SP`, `age.md`); the readme and the word list of `github.com/FiloSottile/age` (its comment names the BIP39 list); gitleaks (`github.com/gitleaks/gitleaks`); the page of `regex` (`docs.rs/regex/latest/regex/`); `hpke` 0.15.3 (`docs.rs/crate/hpke/latest`). **Looked for an audit of `age` a second time, on 2026-12-27:** its source and changelog, the pages on security of `github.com/str4d/rage` and `github.com/FiloSottile/age`, and three searches. None is named anywhere. Both pages name one fault each, the same one, of 18 December 2024, in the part for plugins, which we don't take. The package has tests against the format's own examples. A search result shows a note in SUSE's list of tasks (1193065): somebody there looked at the program `rage` and found it too wide to review with its parts. That page didn't open for us, so we know it only from the search. **Not found or not looked up:** how many patterns gitleaks has and whether `regex` reads them all.
- **On 2026-12-29:** the text of Linear's pages, some read whole and most searched for the point in question; Microsoft on webhooks in Teams; Slack on limits and formatting; Discord on webhooks, mentions and limits; RFC 5545; `cli.github.com` on another host; the API of Origin; Sentry on the states of an error; the readme of `@linear/import` 4.0.13. Nothing was tried.
- **In the code:** `auth.rs`, `call.rs`, `door.rs`, `keyring.rs`, `events.rs`, `access.rs`, `claims.rs` (`may_work_in`), `views.rs`, `search.rs`, `duplicates.rs`, `0001_init.sql`.
