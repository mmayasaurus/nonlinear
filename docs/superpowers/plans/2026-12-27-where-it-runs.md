# Where it runs. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everybody hosts for themselves, any number of people take part, and nothing runs through an account, a server or a key of the people who make Nonlinear.

**Architecture:** What lies between a Nonlinear and its phones and people is a *carrier*: a program at some address that keeps sealed pieces and passes them on, and can read none. All do the same seven things, called `carry/1`. We ship three: the program at Cloudflare from stage 2, tables and functions in a Supabase project, and a small program in Rust that runs on a server of one's own and also inside the app. A set of tests, the kit, decides what is a carrier. The board stays one SQLite database with one writer, on this Mac or later on a server.

**Tech Stack:** That of stage 2, and axum, tokio and rusqlite as here already. For open lines `tokio-tungstenite`, as in 9f. Later `object_store` for places in a cloud and a Postgres client for the copy.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.2, 2.4, 2.8 to 2.10 and 2.13, and what the owner asked for on 2026-12-27. Its first task goes before [stage 2](2026-12-26-stage-2-the-phone.md) and changes that plan. [9f](2026-12-26-stage-9f-people-and-security.md), stage 9g (writing in the same page at the same time), [10](2026-12-26-stage-10-cloud-agents.md) and stage 13 use it.

**In plain words, for the owner:** nobody who uses Nonlinear needs you, your Cloudflare account or a server of yours. Each person picks where their own things pass through: their own free Cloudflare account, their own free Supabase project, a small program on a computer of theirs, or straight to their Mac. Whoever only takes part just needs an invitation. All of these ways carry only locked pieces. You also choose where work is saved: on this Mac, in Google Drive, in a storage of your own, for each project or for one issue. Later the whole Nonlinear can live on a server, too.

# To read out

| Question | Answer |
|---|---|
| **Who hosts what?** | Your board: your Mac. What goes to your phone and to other people: a carrier that you picked, in *your* account or on *your* computer. Their boards: theirs. Agents: on the computer and the plan of whoever owns them. Notices on an iPhone: Apple |
| **What does it cost?** | Cloudflare and Supabase: nothing on their free plans. At Cloudflare about 500 people who mostly read fit into a free day, by 9f's reckoning. At Supabase 100 fit, but they see changes every few minutes instead of every second. A server: what the computer costs, and nothing if you have one. For phones and browsers it also needs a domain, which costs money each year, or Tailscale. Straight to this Mac: nothing. Nonlinear itself: nothing |
| **What does somebody need who only takes part?** | An invitation, and a Nonlinear or a browser. No account anywhere. One exception: if you chose "Straight to this Mac" through Tailscale, they have to be let into that network |
| **Which ways come first, and in which order?** | **1.** Your Cloudflare account, with stage 2. **2.** Your Supabase project. **3.** A server of yours. **4.** Straight to this Mac. After that others, by the kit. The third and fourth are the same small program of ours |
| **What is different at Supabase?** | It can't hand out the phone's app, so a phone needs a second place for that. It is paused after a week in which nothing came. And a copy of your board in a real database, to read with other programs, is a switch of its own there |
| **Where is work saved?** | On this Mac at first. For each project, kind of file or single issue you can choose a folder, a cloud, a storage of your own, GitHub or a connected service. It is always whole here before it goes there |
| **How big is the server without a window?** | Getting the core onto Linux is small: nine places in the code, and a check on Linux with every change. What is around it is big: who the owner is without a window, how windows get in, and that agents and folders are on another computer than the board. A stage as big as the first half of 9f. Judged from reading only |
| **What hangs on the makers?** | The download and new versions, Apple's signature, one small public file for signing in at some services, and where a report goes. Each has a way around it. The table is below |

# The short design

## The words

**Carrier:** what passes sealed pieces on. A page never calls it that. **Home:** the Nonlinear that has the board and decides. **Keeper:** the home, as its carrier sees it. **Place:** a box, a log or a room there. **Door key:** a random key to put into a place or take from it. It opens no text.

## What you get

**In Preferences: "How it gets to your phone and to other people".** First "Only on this Mac", then the ways, each with these five lines in sight:

| | Your Cloudflare account | Your Supabase project | A server of yours | Straight to this Mac |
|---|---|---|---|---|
| **Costs** | Nothing on the free plan | Nothing on the free plan | What the computer costs. For phones also a domain, or Tailscale | Nothing |
| **Works** | Always | Always, but it is paused after a week without this Mac. One press at Supabase wakes it | While it is on | While this Mac is awake |
| **Who sees what** | Cloudflare: locked text, its size, when, and from which internet address. Not a word | Supabase: the same | Whoever runs that computer: the same | Nobody in between. With Tailscale, your Mac's name there gets into a public list |
| **What they could still do** | Whoever has the account can put a false app in front of phones and browsers | Nothing of that kind: the app comes from another place, and whoever has *that* can | As at Cloudflare | Only somebody on this Mac can |
| **If it is gone** | Your work is on your Mac. Phones keep what they had. You set up another one | The same | The same | Phones keep what they had, until your Mac is awake |

"Another one" stands last: a carrier that somebody else wrote. What it costs and when it works, it says itself.

**One project can have a way of its own.** The owner's phones always use the main one. **All of it mixes:** Person A on a Cloudflare account, Person B on a server at home, each taking part in the other's things.

**It works when:**

1. Every carrier that we ship passes the same kit, Supabase too. So does a program that somebody else writes from `docs/carrier.md` alone.
2. The finished program holds no address that isn't on our list with its reason. With nothing set up, it calls nobody, and no carrier is filled in beforehand.
3. Two homes with different carriers share ten things both ways, broken off at random, and lose nothing.
4. A home moves to another carrier while 25 people take part. Everybody with a Nonlinear follows without pairing again, and nothing is lost or done twice.
5. A marker word is nowhere in what a carrier stores, receives or writes down.
6. Somebody who has never opened Terminal puts up their own carrier, at Cloudflare or at Supabase, and shares something over it.
7. A backup from a stranger's place opens on a new Mac with the recovery page, and with nothing else.
8. The copy in a database says the same as the board after 300 random changes, and never holds up anybody.
9. A file that goes to a cloud is whole here until it was compared there, also when the internet goes 20 times in between.

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| **Whoever runs a carrier** (Cloudflare, Supabase, a friend) | Read, change, repeat, swap, hold back, keep yesterday's | Stage 2's sealing and order | Holding back. The numbers don't go on then, and "last heard" says since when |
| The same | **Put another app in front of a phone or browser** that loads it from there | The home compares the files each hour. A Nonlinear loads no app from a carrier, only sealed pieces | Stage 2's hole, with every carrier that hands out the app. It stands beside each choice |
| A stranger with the address | Use up a free day, or fill the disk of a server | First the shape, then the door key. A stranger can store nothing. A server has a measure for each internet address, and one for all strangers | At Cloudflare a day without news. At home a slow line |
| A stranger at a server of one's own | Get from there into the network at home | One small program: no shell, no files but its own, it calls nobody. In the container it has no rights and one folder to write in | A hole in the system or in what stands before it. Keeping a server mended is work |
| **Somebody with the public key of a Supabase project.** Each one who takes part has it | Read or fill the tables; take up the 200 open lines | The tables answer nobody directly. The functions show and take only what fits the door key. The live channels have names that can't be guessed | All lines can be taken up by somebody who was let in once. The way out is a new public key there, which everybody gets by a sealed message |
| Somebody who takes part over Supabase | Send without end. Above 100 messages a second Supabase closes the lines of all | The home counts, and gives the thing a new channel without them | A moment without a live line. Nothing is lost |
| Whoever changes something in the same Supabase project | A rule of theirs that opens our tables | The page looks each day whether tables, rules and functions are as we made them | Whoever has the project can do everything there. What they get is locked text |
| Somebody in the same network | Try the Mac's door | "Straight to this Mac" opens the **carrier's** door, never the server's. The server keeps `127.0.0.1` and its check of `Host` | The carrier's small surface, with an attack of its own |
| Somebody who sends a false "we have moved" | Lead 25 people to an address of theirs | Only the home can seal it. The new address goes through the check of webhooks (9e, `where_to`), and a private one needs a press | Nothing known |
| **Whoever wrote a carrier for others** | Hide something in it | The kit shows that it works, not that it is honest. So none is trusted with a word, and our list says who made it and whether we have read it | It learns sizes and times, and can serve a false app |
| Whoever has the place of the backups | Read the board, or give back an old one | Locked on the Mac first. Inside stands which it is and from when | Taking them away. The local ones stay |
| **An agent that was talked into it** by a page or an issue | Save something private to a folder that others can see | It may use only the places of its project, and each file is a line with its name and place. A new place is the owner's press | What it may save there anyway. Nonlinear can't see with whom a folder is shared |
| Whoever can write in a shared folder | Change a file, so that an agent follows it | What comes back from a place is outside text, and the version from here stays | An agent that follows a marked text anyway |
| Somebody who may write into the copy in a database | Change the board, if that was turned on | Each wish goes through the rights of one key (9e) and says what stood there before | What that key may do |
| **Whoever runs the server with the home** | Read and change everything | Nothing. There the board lies open, as on a Mac | All of it |

## How it works

1. **The interface is what a carrier does, and not a plug-in in the app,** because phones and other people's Nonlinears speak to it too. They get its address and kind in the picture or the invitation. Most speak `carry/1` over plain web addresses. **Supabase is the one exception:** nothing of ours can run there all the time, so our side speaks its language, on the Mac and on the page. An older Nonlinear says "This needs a newer version".
2. **A carrier says what it can do.** `about` lists its parts: `box` (must be there), `app` (hands out the phone's app), `wait` (holds a request until something is there), `log` (one for each shared thing, written once, read by any number), `line` (one open connection for each device), `room` (passes messages on and keeps nothing). What is missing has a slower way: without `line` one asks, without `log` each person gets a box. Without `room` nobody can write in the same page live, and it says "Not over this one".
3. **It says its limits, too:** the biggest piece, how much may wait, how many places and lines, and what a day or a month has, of which kind. "None that I know of" is an answer. **No such number stands in the interface or in the app.** The Mac cuts its pieces and sets its pace by them: one pure function finds the shortest time between two steps with which the month lasts.
4. **A log and its doors.** Only the home writes there. Each person has a door key of their own to read it. To take somebody out, the home removes that door and makes a new key for the thing. The carrier doesn't note who has read how far, so a reader costs no row. Sealing and signing a log is 9f's.
5. **Everything of one home is one:** boxes, logs, lines and rooms share one object at Cloudflare, one project at Supabase, one file on a server, because the free time awake at Cloudflare is only enough for one (9f).
6. **Boxes stay** for the owner's phones, for mail to the home, and for cloud agents.
7. **Our own program** keeps places in an SQLite file of its own. On a server it has one folder, in the app a port of its own that can be turned on.
8. **Lock on the way** (`https`). Without it a phone has no camera, no app that opens without internet, and no notices. Cloudflare has it. A server gets it from a program in front that fetches certificates, such as Caddy, or from Tailscale. Between two Nonlinears one made at home is enough, because the invitation holds its fingerprint.
9. **Moving to another carrier.** The new one is tried first, then both work side by side. Each one who takes part gets a sealed "We have moved" with the new address and door key. A Nonlinear goes there by itself. The page counts them, and the old place is emptied after a yes.
   **Phones and browsers can't follow by themselves.** Their key can't be copied out, and belongs to the address that the app came from. So each scans once at the new address, after it has sent what still waits. **Two ways around it:** a domain of one's own, which costs money, or an app that lies at a second place, as with Supabase. Then the address stays, and what is behind it changes.
10. **One home at a time,** or two agents could have the same issue. Moving the home is a handing over: the old one stops and makes a last backup, the new one checks it, and only then says that it is the home. The old folder opens to be read only.

## Supabase, in full

**The tables** lie in a schema of their own, `nonlinear_carrier`, that Supabase's interface doesn't hand out. Seven functions stand in front of them: `nl_about`, `nl_place`, `nl_empty`, `nl_exchange`, `nl_after` and `nl_put`, which are the calls of `carry/1`, and `nl_first`, which hands out the next number in a room. They run as a role `nl_carrier` that can do nothing else and for which the rules on rows hold as well. So each door is checked in one place, by the database.

| Table | Holds | The home's door | A door that may take | A door that may put | Everybody else |
|---|---|---|---|---|---|
| `keeper` | the hash of the home's door key, the plan (Free, Paid, my own server), our version | reads; changes the plan | nothing | nothing | nothing |
| `places` | place, kind, until when, closed | all | its own line | its own line | nothing |
| `doors` | place, hash of the door key, take or put | all | nothing | nothing | nothing |
| `frames` | place, direction, series, number, piece, `fresh`, the locked bytes, when | all | reads those of its place that go to it | adds one to its place, toward the home, only the next number, not above the size | nothing |
| `channels` | place, the live channel's name (32 random bytes), since when | all | the name for its place | the same | nothing |
| `turns` | place, turn, the last number that was given | all | asks for the next number in its room | the same | nothing |
| `realtime.messages` (Supabase's own) | only the rule who may join a live channel | whoever knows a name that stands in `channels` may listen and send | the same | the same | nothing |

**How a device shows who it is.** Three things, as at every carrier: the project's public key, which is no secret and only leads to the door; its *door key*, handed over inside each call and never in an address, of which the database has only the hash. The function puts it where the rules on rows read it, for this one call; and the sealing and signing inside, which only the home and the others judge. **Nobody signs in at Supabase,** and Nonlinear never has the project's secret key. The ways compared:

| Way | For | Against | |
|---|---|---|---|
| **The door key inside the call** *(my pick)* | The same as at every carrier. Taken away, it is shut at once. Works from a page, too | Live channels can't see it, so there the secret name decides | **Yes** |
| The door key in a header | Supabase describes how a rule reads one | A page may only send the headers that a list allows, and by PostgREST's own page ours isn't on it | No |
| Supabase's sign-in without a name (`anonymous`) | Made for it, also for live channels | A second kind of account beside ours, 30 an hour from one internet address, and they pile up | No |
| Passes that the home signs with a key of its own | One proof for tables and channels | That key opens the whole project, and whoever is taken out stays in until their pass ends | No |

**Open lines and live rooms.** One line for each device, joined to a channel for itself and one for each log and room that it may see. The messages go through and are kept nowhere. **Supabase asks its rules only when somebody joins.** Whoever is taken out would go on hearing, so the thing gets a new channel, and the others get its name, sealed. "Allow public access" is off, so only names that stand in our table open. *If such a channel doesn't open without a sign-in (Task 3),* it stays on, and the secret name alone does it. One press less, but whoever has the public key could then use up the month with channels of their own. A line ends after a day and begins again by itself.

**What it can't do, and what happens then:** it gives messages in a room no common number. 9g needs one for two things: who may begin a live text, and which of two who move the same thing came later while the home sleeps. For these the sender first asks `nl_first`, and sends the number along. Letters need none. It can't hold one sender to a measure, and it doesn't say how many are sending: the home does both, and while it sleeps each one counts in their own room. Nobody tells us how much of the month is used, so the home counts, and the page says "about". Above 200 open lines the next one asks every 15 seconds. Pages are sent as plain text without a domain, so **the phone's app comes from a second place:** the owner's Cloudflare account, for the files only, which cost nothing there, or their own pages at GitHub. With that a phone needn't be paired again when the carrier changes, because its address stays.

**Paused after a week.** Supabase counts "a few user requests to the database each day" as enough, and the home's sign of life is that. So it only happens when the Mac was off that long. Then the page says "Supabase has paused your project. Press *Resume project* there", with the link, and nothing is lost for a year.

**A month on the free plan:** 2 million messages, counted once sent and once for each who gets it; 5 GB going out; 500 MB in the database; 100 messages a second, as an average over a minute; a channel above it is closed. Reckoned for 30 days in which everybody looks for 8 hours and something changes all the time, a step of 4 KB:

| | A step every | Messages of 2 million | Going out of 5 GB |
|---|---|---|---|
| The owner's two phones, looked at 4 hours each | 10 seconds | 9% | 8% |
| 5 people | 8 seconds | 32% | 48% |
| 25 people | 40 seconds | 28% | 48% |
| 100 people | 2 minutes 40 | 27% | 48% |
| 5 of them write 200 changes a day each | | 6% | 7% |

**What goes out is used up first,** and the time between two steps gives way, never a step. A file of 6 MB takes 8 MB each time that somebody opens it, so about 600 a month. What goes along at first is 5 MB for each log there, not 20. Usual days are far below all this. **Writing live in the same page** takes the most:

| Writing at the same time, one of them at the home | Everybody sends every | Hours in a month |
|---|---|---|
| 2 | half a second | 69. With ten a second it would be 14 |
| 5 | half a second | 8 |
| 5 | second | 16 |
| 25 | 12 seconds | That isn't live any more. The page says "Take turns, or use Cloudflare for this" |

**What somebody without Terminal presses:** 1. At Supabase: *New project*, a name, a region, a password. 2. In Nonlinear: "Supabase", and paste the project's address and its *publishable* key. 3. "Copy the text". 4. At Supabase: *SQL Editor*, paste, *Run*. 5. There, under *Realtime*, switch off "Allow public access". 6. In Nonlinear: "Look whether it works". Each step has a picture and says what one should see. No secret key is needed. A new version of ours is steps 3 and 4 again. Under "More options": a key that is limited to this one project, used once, as for Cloudflare.

**Supabase on a server of one's own** (Docker, at least 4 GB of memory) is the same, without a month and without a pause.

## Choices

**Supabase's own client, or ours?** On the page `@supabase/realtime-js` for the open line (MIT, Supabase's own), and nothing for the seven functions: they are plain calls. *My pick,* because the line's language is Supabase's to change. For Rust its pages name no client of its own. So there a small one over `tokio-tungstenite`, by the page that describes the language: join, send, get, a sign of life every 25 seconds. The whole of `supabase-js` isn't taken: its sign-in and storage aren't needed.

**One program for Cloudflare and for a server, or two?** Cloudflare's own runtime `workerd` is open (Apache-2.0) and can, by its makers' pages, host Durable Objects on one's own machine. So stage 2's program could very likely run there. The same pages speak against shipping it that way today:

| | `workerd` with stage 2's program | A small one of our own in Rust *(my pick)* |
|---|---|---|
| How finished | Keeping objects on the local disk is marked "EXPERIMENTAL; SUBJECT TO BACKWARDS-INCOMPATIBLE CHANGE". So is handing out files. On open lines that sleep, its page says nothing | Ours to keep |
| Is it needed anyway? | No | **Yes.** "Straight to this Mac" and the home on a server need a carrier inside our program |

So there are two programs, and the Rust one does three jobs. The kit holds them and Supabase to the same behavior. **`workerd` isn't ruled out:** the guide names it with "Not tried yet. It may not work", and Task 3 lets the kit loose on it.

**Other services with a free plan,** for whoever writes a carrier with the kit

| Service | What fits | What it lacks | Verdict |
|---|---|---|---|
| **Deno Deploy** | 1 million requests a month | **It closes six months after 9 October 2026,** by Deno's own post | Out |
| **Firebase (Firestore)** | Its 20,000 writes a day are enough for two phones | Whether door keys can be checked there without a paid program: not looked at | For the kit |
| **Render** | Runs our own program | Free, it sleeps after 15 minutes and its files don't stay | Only paid, as a server of yours |

**A phone straight to the Mac: how the lock gets there**

| Way | For | Against | |
|---|---|---|---|
| **Tailscale's `serve`** *(my pick, first)* | A real certificate. It hands on to a port on `127.0.0.1`, so nothing of ours listens on a network | An app on each device. Its free plan is for up to 6 users and "only suitable for non-commercial use". The Mac's name there gets into a public list | **Yes** |
| A certificate made at home, in one's own network | Nobody else is needed | An iPhone has to be told in its settings to trust it. Not tried yet. Between two Nonlinears it works without that | "More options" |
| A tunnel, such as Tailscale's Funnel | Works from everywhere | Everybody can try this door | "More options" |

**Putting it up at Cloudflare without Terminal**

| Way | For | Against | |
|---|---|---|---|
| **A key that the owner makes at Cloudflare,** pasted once *(my pick)* | No Terminal, nothing to install. Cloudflare describes each call. The files come from this Mac, not from us | For that moment Nonlinear holds a key that may change every program in that account. Cloudflare's list has no narrower one. So: an account with nothing else in it, the shortest time, used once, never saved, and a link to delete it | **At first** |
| Cloudflare's own tool in Terminal, as stage 2 has it | Nonlinear sees no key at all | Terminal, and Node has to be there | "Do it yourself in Terminal", beside it |
| Cloudflare's "Deploy" button | A few presses | Builds from *our* repository, and needs an account at GitHub | No |

**The board in another database**

| Way | What it takes | |
|---|---|---|
| Postgres, Supabase or Turso *as* the board | **More than the others, not less.** About 500 questions in SQLite's own words, 28 tables, a search that only SQLite has (FTS5), and rules that hold because there is one writer. "One agent for each issue" was proven with 200 real programs, on SQLite only. All of that again, and kept up twice. With Turso the words stay, but a write goes to its computer first, so without internet nobody can claim | **No.** Whoever wants it for "always awake" or "many of us" gets that from the home on a server |
| **A copy that is always up to date,** to read: Supabase first, any other Postgres by the same work | A job that follows the history and writes plain tables. Readable there, or it would be of no use | **Yes,** after 9e, Task 12 |
| The same in Turso or an SQLite file somewhere else | The same job with another writer at its end: a small piece more | Yes, after the first |
| **Changes in the copy that come back** | Each row that somebody changes becomes a wish, with what stood there before. The home takes it like a call by a program with a key (9e): the same rights, the same rules, a no with its reason. About as much work as the copy, and an attack of its own | **A choice, off at first,** Task 12b |
| **Backups to a place of one's own** | They are made and checked already. Missing: a lock, and sending | **Yes,** first of the three |

**Another folder or drive.** A second disk at the Mac works. **A network drive is a fact, not a rule of ours.** SQLite's makers say "WAL does not work over a network filesystem", and Nonlinear needs WAL so that many can read while one writes. If the drive says so, the start is refused already. What works is offered: backups there, or the home on that very computer. Else: "Use it anyway. It can break the database."

**Where work is saved**

| Place | How | What was read |
|---|---|---|
| This Mac, another disk, a NAS | A folder | |
| **iCloud Drive, Google Drive, Dropbox, OneDrive, Box** *(first for clouds)* | The folder of the company's own Mac app. No sign-in with Nonlinear, no key | Google and Dropbox put it into `~/Library/CloudStorage` by their pages. Files can be there by name only and come down when opened |
| **A storage of one's own that speaks S3** | Address and key, by `object_store` | Cloudflare R2: 10 GB free, but it is turned on by a "checkout flow". Supabase: 1 GB free, a file up to 50 MB; its key opens *all* storage of that project |
| Nextcloud and others with WebDAV | The same | |
| GitHub, a connected service | Stage 3; the hub of the plan for tools | |
| "Another cloud…", by **rclone** (MIT), which the owner installs | One run for each file, and never its standing service: whoever reaches that has, by its own page, the same as the owner's Terminal | **Not for Google:** its shared sign-in "will stop working during 2026", so each one needs an app registered at Google, and until that is published the sign-in ends each week. **Not for iCloud:** it wants the real password of the Apple Account and calls itself experimental. For both the folder is better |

**Two facts.** *The running database* never lies in such a folder: SQLite's makers say that a copy made in the middle of a change can be broken. A copy of it may. *A git repository:* git's own page says "not to use a cloud syncing service to sync any portion of a Git repository, since this can cause corruption". The page says that once, and the owner may do it anyway.

## What hangs on the makers

| What | Why it hangs on us | The way around it |
|---|---|---|
| The download and new versions | They lie at GitHub, in this project's account | Another address with its own key (stage 13, Task 5), or build it yourself |
| Apple's signature | It is made with a membership | Your own build opens on your Mac without one. Or sign with your own (13, Task 4) |
| The small public file for signing in at some services | One file with the name "Nonlinear" at an address of ours (plan for tools) | Type an app number of your own, or the address of your own file |
| "Sign in with ChatGPT", if it is built | Somebody has to register an app there | Your own registration. That plan has to say it |
| Where a report of trouble goes | This project's page at GitHub | Another address (13, Task 7). Nothing is ever sent by itself |
| The contact in notices to Apple, and the name given to services | This project's public address (stage 2) | A line under "More options" |
| The container for a server | It lies in this project's list at GitHub | The guide builds it from the source in one step |

**Today the program calls no address but its own on this Mac,** by its source. A finished build wasn't looked at.

## What it won't do

- **Run a carrier for others.**
- **Keep a home at two places at once.**
- **Take a change from a copy past the rules.** What comes back goes the way of every program with a key.

# What only the owner can decide

**Decided on 2026-12-27:** the order Cloudflare, Supabase, a server of yours, straight to this Mac, then others by the kit. The copy in one's own database is built, too. Nonlinear may take a key for Cloudflare once, never saved, so that nobody needs Terminal; Terminal stays beside it. Everything that gets connected has a guided walk.

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **Phones scan once more after a move.** You asked that nothing has to be paired again. For Nonlinears that holds. For phones only if their app lies at an address that stays | Accept it. The page says it before the press | As recommended |
| 2. **With Supabase a phone needs a second place for its app.** Which one do we offer first? | Cloudflare, for the files only: free and not counted. Beside it one's own pages at GitHub | Cloudflare |
| 3. **May changes in the copy come back?** It is built as a choice, off at first. When? | When somebody asks. The copy to read comes first | When somebody asks |
| 4. **When is the home on a server built?** | A stage of its own, after 10 and the first half of 9f. The check on Linux comes earlier | As recommended |
| 5. **A finished container in this project's name?** It hangs on us, and needs a new version whenever something in it has a hole | Yes, with the guide to build it beside it | Only the guide |
| 6. **The yes for each way** (Tasks 9 and 20) | Asked for each by itself, with what the attack found | It stays "Not yet" |

# What can be set

The first choice is in bold. "Folded" means under "More options". **What costs money or gives rights is in sight, also while it is off.**

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| How it gets to your phone and to other people | **Only on this Mac** / your ways | The five lines of each way | In sight | 8 |
| For this project | **As everywhere** / another way | The same | The project, in sight | 8 |
| Straight to this Mac, through | **Tailscale** / my own network / a tunnel | "Whoever is in that network can try the door." A tunnel: "Everybody can try this door." | In sight | 6 |
| Your plan at Cloudflare, at Supabase | **Free** / Paid | Paid: "Cloudflare can then bill you." | In sight | 8 |
| How much of it Nonlinear may use | **Half, then slower** / another share / no end | "It may stop until the next day." At Supabase: "until the next month" | Folded | 8 |
| The old way after a move | **Until I empty it** / after a number of days | "Who hasn't moved by then needs a new invitation." | Folded | 7 |
| Backups also to | **Nowhere** / a place; **locked** / not locked | "Without the recovery page nobody can open them, you neither." Not locked: "Whoever has that place can read your whole board." | In sight | 11 |
| How long backups stay there | **For good** / a number, or a time | "For good fills it up." | Folded | 11 |
| A copy in my database | **None** / Supabase / another Postgres, with a tick for each kind | "Supabase can read this copy, and so can whoever opens it there." "Conversations can hold keys." | In sight | 12 |
| How often | **As it happens** / each hour / each day / only when I press | | Folded | 12 |
| Changes there come back | **No** / Yes, with the rights of this key | "Whoever can write there can change your board." | In sight | 12b |
| Where work is saved | **This Mac** / a place, for all, a project, a kind of file, one issue; "Also a copy in …" | A folder in a cloud: "Whoever can open this folder can read them." | In sight: one line. By kind: folded | 11c |
| Only in the cloud, not on this Mac | **Never** / after a number of days / once it is compared | "Without internet you can't open it then." | Folded | 11c |
| May agents add places, or take things away there | **No** / Yes, for one or all | "Then an agent decides who gets to see your work." | "What agents may change", in sight | 11e |
| Where the data lies | **This Mac** / another folder | "If that disk is away, Nonlinear can't open." | Folded | 10 |

# The build plan

## Global Constraints

Those of 1b and stage 2 hold, and:

- **A carrier is never trusted.** No task may give one a word, a name, or a decision, whoever runs it.
- **Two clients and no more:** `OverHttp` for every program that speaks `carry/1`, and `OverSupabase`. Whatever else differs comes from `about`, also each limit, which can be "none". Above the trait `Carrier` no code asks which one it is.
- **What isn't in the kit isn't promised.** A change to `carry/1` changes `docs/carrier.md`, the kit, both programs and the text for Supabase in one pull request. The number goes up if an old side can't go on, and a home speaks the last two.
- **`crates/server` keeps listening on `127.0.0.1` only.** The carrier in the app has a port and an address check of its own.
- **The kit** speaks to another address than `127.0.0.1` only when a person types it.
- **A rule of another company** is shown only where an account can be closed or limited for it, only when somebody picks that choice, once, in one sentence with a link. Here that is one: a tailnet on the free plan that is used for work. "Tailscale can suspend an account for this. Read it at Tailscale." Its terms don't say it clearly, its page on prices does.
- **Every length of time has an end that means "Never", "For good" or "No end".** In the code that is `None`, never 0 and never a big number. The days and months of Cloudflare and Supabase aren't meant: they are facts.
- **On a page a service has its name and says what it does there,** never "the company": "Cloudflare, which passes messages between your phone and this Mac".
- **No key of a project at Supabase that opens everything** is ever asked for. If somebody pastes one (`sb_secret_`, or the older `service_role`), it is refused before it is saved, with the name of the right one.
- **Whoever builds something that gets connected brings its walk in the same pull request,** as steps for the one part that all walks use (it comes with stage 2's first walk): what one needs before, one thing to do on each page, a check of each step by Nonlinear itself, what to try if it fails, all fields on one page for whoever knows it, and how to take it away. Somebody who has never done it goes through it once. This plan brings nine: Cloudflare without and with Terminal, Supabase, a server, straight to this Mac by Tailscale and at home, the copy in a database, a storage in a cloud, the place for backups.
- **What a word means** stands behind the little "i", never in the open.
- A task that makes a setting brings its row for the table of stage 13. A new package gets its license and documentation read first (`object_store` 0.14.3 is MIT or Apache-2.0).

## Review Focus

1. **A carrier that passes the kit and still loses a piece.** Pinned in Tasks 1 and 5.
2. **"Straight to this Mac" gives somebody the server's door** in place of the carrier's. Pinned in Task 6.
3. **A move is cut off in the middle.** Pinned in Task 7.
4. **A key for Cloudflare lands in a log, an error or a backup.** Pinned in Task 4.
5. **Two homes think that they are the home.** Pinned in Task 19.
6. **One rule on rows too many or too few at Supabase:** a door reads another one's place. Pinned in Task 4b.
7. **A file is taken away here before it is whole there.** Pinned in Task 11c.

## File Structure

```
docs/carrier.md                   the interface on one page (Task 1)
docs/hosting.md                   a guide for each way, and what hangs on the makers (Tasks 2, 8)
docs/addresses.txt                every address in the program: who asks, why, how to change it (Task 2)
docs/security/carriers.md         the threat model, a part for each carrier, and what the attacks found
crates/wire/src/carry.rs          the types of carry/1
crates/server/src/carry/          mod.rs (Carrier)  over_http.rs  over_supabase.rs  line.rs  used.rs (counts)  pace.rs
supabase/                         carrier.sql copy.sql, what one pastes there; test/
web/src/phone/                    over_supabase.ts, beside the carrier of stage 2
crates/carrier/src/               lib.rs door.rs boxes.rs logs.rs lines.rs rooms.rs files.rs keeps.rs main.rs
crates/carry-kit/src/             main.rs, one file for each part, liar.rs (a stand-in that sits before any carrier)
crates/server/src/put_up.rs       puts the program up at Cloudflare with a key that is used once
crates/server/src/moving.rs       crates/core/src/{carriers,copy_out,places,saved}.rs
crates/server/src/places/         folder.rs cloud_app.rs s3.rs webdav.rs rclone.rs
deploy/                           Dockerfile compose.yml nonlinear-carrier.service
```

## What can run side by side

```
before stage 2     1 the interface and the kit ─┬─ stage 2, in its new words ─┐
                   2 what hangs on the makers   └─ 3 trials                   │
right after it     1b logs, lines and rooms ─┬─ 4b Supabase: tables ─ 4c its lines and rooms ─┐
                   4 Cloudflare without Terminal                                              ├─ 7 moving ─ 8 the page ─ 9 attack, the yes
                                             └─ 5 a server of yours ─ 6 straight to this Mac ─┘
any time after 1b  10 another folder · 11 backups elsewhere ─ 11b places ─ 11c saving ─ 11d the kinds ─ 11e agents and pages
after 9e           12 the copy ─ 12b what comes back                    after 9f: 21 new homes ─ 22 a model over the same line
a stage of its own 13 Linux (with stage 10) ┊ 14 a design first ─ 15 the owner ─ 16 the ways in ─ 17 agents ─ 18 people ─ 19 handing over ─ 20 attack, the yes
```

---

# Part one: before stage 2

### Task 1: The way of speaking, and the kit

**Files:** Create: `docs/carrier.md`, `crates/wire/src/carry.rs`, `crates/server/src/carry/{mod,over_http,used}.rs`, `crates/carrier/` (boxes in memory), `crates/carry-kit/`. Test: `crates/carry-kit/tests/kit.rs`. **Waits for** nothing. **Has to be in before** stage 2's Tasks 6 and 8. **Interfaces, produces:**

```
GET    /v1/about                                 with any door key: About. Without one: the 404 that everybody gets
PUT    /v1/place/{place}                         keeper: { kind, doors, until }. Again: the doors as they are now
DELETE /v1/place/{place}                         keeper: empties it, leaves one last frame if there is one
POST   /v1/exchange                              keeper: frames up, "taken up to"; back: mail, who is looking, strangers refused
GET    /v1/place/{place}/after/{series}/{n}      a door that may take: frames, and when the home was last here. ?looking= ?wait=
POST   /v1/place/{place}                         a door that may put: one frame
GET    /v1/line                                  one WebSocket. Places and door keys are in its first message, never in an address
```
```rust
pub struct About { pub speaks: Vec<u32>, pub program: String, pub version: String, pub parts: Vec<CarrierPart>, pub limits: CarrierLimits }
pub enum CarrierPart { Box, App, Wait, Log, Line, Room, #[serde(other)] Unknown }          // a newer one doesn't break an older home
pub struct CarrierLimits { pub piece: Option<u64>, pub waiting: Option<u64>, pub places: Option<u64>, pub lines: Option<u64>, pub stored: Option<u64>, pub allowance: Vec<Allowance> }
pub struct Allowance { pub of: Of, pub most: u64, pub used: Option<u64>, pub ends_at: Ms }      pub enum Of { Requests, Rows, Messages, Out }   // a day at Cloudflare, a month at Supabase. `used: None`: the home counts. 9f's "Count"
pub fn step_every(looking: u32, step: u64, share: Option<f32>, limits: &CarrierLimits, now: Ms) -> Duration;                                 // pure, pace.rs: the table "A month on the free plan"
pub struct PlaceId(String);                    // 32 random bytes as letters. Says nothing, not even whose
pub enum PlaceKind { Box, Log, Room }          pub struct DoorHash { pub hash: [u8; 32], pub may: May, pub most: Option<f32> }      pub enum May { Take, Put, Both }

pub trait Carrier: Send + Sync {               // crates/server/src/carry/mod.rs. What a home and a Nonlinear that takes part need
  fn about(&self, key: &DoorKey) -> Result<About, CarryError>;
  fn place(&self, keeper: &DoorKey, place: &PlaceId, as_it_is: &PlaceNow) -> Result<(), CarryError>;
  fn empty(&self, keeper: &DoorKey, place: &PlaceId, last: Option<&Frame>) -> Result<(), CarryError>;
  fn exchange(&self, keeper: &DoorKey, up: &Up) -> Result<Down, CarryError>;
  fn after(&self, key: &DoorKey, place: &PlaceId, from: Mark, how: &Asking) -> Result<Frames, CarryError>;
  fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError>;
}                                              // Task 1b adds `line`
pub enum CarryError { NotThere, NotOurs, UsedUp { until: Option<Ms> }, TooBig { most: u64 }, Full, NotACarrier(String), OtherVersion(Vec<u32>) }
```

`Frame` is stage 2's (its Task 5). **Of the open head a carrier reads version, place, direction (a log has none), series, number, piece and `fresh`,** and hands on the rest, so 9f can add its sender. In the kit a frame has random bytes in place of sealed text, because a carrier can't tell. `most` is how many messages a second a line may send (9f gives the numbers). `carry-kit <address>` runs everything that `about` names, over the address alone, so a carrier can be written in any language. Each test goes through the trait, so the same ones run over `OverSupabase`.

- [ ] **Step 1: Write `docs/carrier.md`,** one page, from which alone somebody can build a carrier: the addresses, the head, the parts, what a carrier must do and never do.
- [ ] **Step 2: Write the kit,** for `box`, `app` and `wait` in full. `log`, `line` and `room` come with Task 1b:

```rust
without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same()   // byte for byte, also for a place that isn't there
a_door_that_may_take_cant_put_and_the_other_way_round()
only_the_keeper_opens_closes_and_exchanges()
what_was_taken_in_is_there_after_a_hard_stop()          // the kit is told how to stop and start the carrier; without that it says "not looked at"
two_puts_of_the_same_number_leave_one()                 fifty_puts_and_exchanges_at_once_lose_none()
fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there()
a_closed_place_gives_only_its_last_frame()              an_unpaired_place_goes_by_itself()
the_doors_as_they_are_now_shut_out_whoever_isnt_among_them()                // at once, also on an open line
it_keeps_to_the_limits_that_it_names()                  // one byte more than `piece` is TooBig, and says the number
a_day_that_is_used_up_is_said_with_its_end()            a_request_that_waits_ends_with_the_first_frame()
the_app_comes_byte_for_byte_with_the_right_headers()    // those of stage 2, Task 6
nothing_it_answers_says_what_kind_of_piece_it_was()
```
- [ ] **Step 3: The liar.** `Liar`, around anything that is a `Carrier`, so around Supabase too; and `carry-kit liar <address>`, which stands before a program and so also lies to the page. It repeats, drops, swaps, delays, mixes places and gives back yesterday's state. Stage 2's Tasks 8 and 13 use it in place of a stand-in of their own.
- [ ] **Step 4: Implement** `OverHttp` and the Rust carrier with boxes in memory, until the kit passes. It is stage 2's stand-in and becomes the real one in Task 5. **Show that the kit bites:** ten breaks, each seen by its own test. Run: `cargo test -p nonlinear-carry-kit`. Expected: all pass.
- [ ] **Step 5: What stage 2 does from the first day, so that nobody pairs twice.** In its table "The keys", each phone and the Mac get **a second key pair, only for signing** (ECDSA with P-256), because one made for opening can't sign (9f). In its Task 5 `Pair` gets `my_sign` and `their_sign`, and the hello carries both public halves. In its Task 7 `devices` gets `sign_key`. In its Task 8 the picture holds the Mac's signing half, too. In its Task 3 the row on keys that last for weeks counts for both.
- [ ] **Step 6:** An agent that has seen only `docs/carrier.md` writes a tiny carrier in another language. Where it has to ask, the page is mended. **Commit:** `git commit -m "wire, server: one way of speaking for everything that carries sealed pieces"`

### Task 1b: Logs, open lines and rooms

**Before 9f's Task 6b,** and before live pages for one person with two devices. **Files:** Modify: `online/src/`, `crates/carrier/src/{logs,lines,rooms}.rs`, `crates/carry-kit/`, `docs/carrier.md`. Test: the kit.

- [ ] **Step 1: Read 9f as it is by then,** and correct the interface where it needs more. The table "What this plan needs from a carrier" there is the measure.
- [ ] **Step 2: Write the failing tests** into the kit: a frame is written once, whether 2, 5, 25 or 100 read it, and a reader costs no row; who was away gets exactly what they missed; who came later gets from where their door begins; a door that is taken away ends that line within a second; one line hears of all places of a device, takes its mail and says what is looked at; it sleeps and wakes without losing anything; a room keeps nothing, and passes each message on once, in one order with a number, to those on the home's list; everybody in a room hears how many are sending right now in all rooms of this home; a line that sends more than its `most` is closed and may come back after a wait that doubles; 100 in a room where 5 write; one slow reader holds up nobody; a line that breaks 20 times. What a carrier can't do it says in `about` (`numbered`, `measured`), and the test then looks for the way around it.
- [ ] **Step 3: Run, implement in both programs, run.** At Cloudflare all of it is one object, by 9f's reckoning, and lines sleep in between. **Commit:** `git commit -m "online, carrier: logs, open lines and rooms"`

### Task 2: What hangs on the makers

**Files:** Create: `docs/addresses.txt`, `scripts/check-addresses.sh`, `docs/hosting.md` (its first part). Modify: `.github/workflows/ci.yml`, `AGENTS.md`, `scripts/test-guards.sh`. Test: `crates/proof/tests/calls_nobody.rs`

- [ ] **Step 1: Write the failing tests:** the script looks into the *finished* app, `non`, the page and the carrier for every web address, and stops at one that isn't in the list; each line says who asks, when, what goes along and how to change it, or "only text, never called"; a made-up address in each of the four is found. **The program itself:** started new, with a moved clock and a proxy that writes down each call, it calls nobody. With one thing turned on, only that thing's address.
- [ ] **Step 2: Implement.** "What hangs on the makers", the table above, is a page under Preferences, "Version", and in `docs/hosting.md`. `AGENTS.md`: nothing may count on a service that only the makers have, and a new address needs its line. **Commit:** `git commit -m "docs, scripts: name every address in the program and what hangs on the makers"`

### Task 3: Trials

**Files:** Create: `docs/notes/carriers-trial.md`. Trial code stays in the scratch folder. The rows without "(owner)" need no account.

| Question | What the pages say | If it doesn't work |
|---|---|---|
| Does stage 2's program pass the kit on `workerd`, also with sleeping lines? | One instance keeps objects on local disk, experimental. *Nothing on sleeping lines* | The guide says so. We ship ours anyway |
| What does our database do on a network drive of another Mac? | SQLite: WAL doesn't work there | "Use it anyway" goes, and the page says that it can't be opened |
| **(owner)** Does an iPhone take the app from `tailscale serve`: Home Screen, camera, storage, a notice? | It has a real certificate. *Nothing on Home Screen apps* | "Straight to this Mac" is for Nonlinears only, and a phone needs one of the other ways |
| **(owner)** Does it take a certificate made at home, once that is trusted in its settings? | *Not found* | Tailscale only |
| Does the Mac ask before Nonlinear may reach, or be reached by, a computer at home? | *Not found* | One sentence before it asks |
| Supabase, with an empty project and made-up words **(owner)**, or its own program in CI: does a live channel open with the public key alone, by a rule on its name? | Rules, the topic and headers are described. *That it works without a sign-in: not on that page* | The secret names alone, with "Allow public access" on |
| May functions there belong to a role of ours, for which the rules on rows hold? | Roles can be made. *Not said for functions* | The check of the door inside each function, once more as a test |
| Does a user of ours for the copy get in through the shared way in, made with a scrambled password? | The form of the name is shown (`user.project`). *Not said for users of one's own* | The direct way, if this Mac has the new kind of address. Else functions with a door of their own, as for the carrier |
| How does Supabase count toward its 100 messages a second: sent, or also delivered? Do our locked bytes go through as they are? | A month counts both. Bytes go since version 2.91 of its program, and ours speaks the same form | Slower, and the table is corrected |
| May the phone's app lie at a second place, with a list of allowed addresses in the page itself? | *Not tried* | Cloudflare only, which can send that list along |
| Does the Mac say of a file in `~/Library/CloudStorage` whether it went up, for each of the five? Is it known that one is there by name only? | Apple has such a mark for iCloud. *For the others only people outside of Apple say so* | "Handed to Google Drive" in place of "In Google Drive" |
| What does the Mac ask when Nonlinear first writes there? | *Not found* | One sentence before it asks |
| **(owner)** Can a program put up the online copy by Cloudflare's calls alone, with the SQLite object and the setting that turns logs off? | Files, program and keys are described. *An SQLite object, and logs: not on that page* | Terminal, with each line to paste |

- [ ] **Step 1: On this Mac,** the rows that need nobody. **Step 2 (owner): Yes or no** to the three with an iPhone or an account, with made-up words and an empty place. **Step 3: Write down** what happened. **Commit:** `git commit -m "docs: record what the trials of the carriers showed"`

---

# Part two: right after stage 2

### Task 4: Cloudflare without Terminal

**Waits for** the trial. The owner has said yes to the key. **Files:** Create: `crates/server/src/put_up.rs`. Modify: `crates/wire/src/window.rs`, `online/`. Test: `crates/server/tests/put_up.rs` against a stand-in for Cloudflare's calls. **Interfaces, produces:** `WindowOp::{PutUp { account }, TakeDown { account }}`; the key comes through the pane that the app draws, never through the page, as `OnceKey`, a type that can't be printed or saved.

- [ ] **Step 1: Write the failing tests:** a marker word as key is in no log, error, event, answer, file, backup or crash; it is gone after the last call, also when one fails; each step can fail and the next try goes on; other programs in that account are named first and never touched; what is put up is byte for byte what `npm run deploy` puts up, with logs and preview addresses off; a new version goes the same way and asks for a new key; "Take it down" takes away only ours, after a yes; at the end stands "Delete the key now", with the link.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server: put up the online copy with a key that is used once"`

### Task 4b: Supabase: the tables and their doors

**Waits for** Task 1 and its two trials. **Files:** Create: `supabase/carrier.sql`, `crates/server/src/carry/over_supabase.rs`, `web/src/phone/over_supabase.ts`. Modify: `ci.yml` (a job on Linux with a real Postgres, and one with Supabase's own program for one's computer; its license is read first), `crates/carry-kit/`. Test: the kit, `supabase/test/doors.sql`, `crates/server/tests/over_supabase.rs`. **Interfaces, produces:** the seven functions and seven tables of "Supabase, in full"; `OverSupabase { project: Url, public_key: PublicKeyOfProject }`, which is a `Carrier`; `fn text_to_paste(keeper: &DoorHash, plan: Plan) -> String`, pure: it holds a hash and no key.

- [ ] **Step 1: Write the failing tests,** first for the doors, each as somebody who has only the public key, and straight at the tables too, not only through the functions:
```sql
nobody_reads_or_writes_a_table_directly                -- every table, every kind of call, as `anon` and `authenticated`
a_door_sees_its_own_place_and_no_other                 -- 3 homes' worth of made-up places, each door against each row: the table above, cell by cell
a_door_that_may_put_adds_only_the_next_number          -- not again, not a gap, not the other direction, not above the size, not into a closed place
a_door_that_was_taken_away_is_shut_at_the_next_call
a_wrong_door_and_a_place_that_isnt_there_answer_the_same
a_function_does_nothing_with_a_strange_search_path     -- names in the script are whole
the_text_pasted_twice_changes_nothing_and_a_newer_one_keeps_every_frame
it_touches_nothing_else_in_that_project                -- a project with tables of its own, compared before and after
```
Then in Rust and on the page: the whole kit for `box` and `log`; two exchanges at once are one after the other; a key that opens everything is refused before it is saved or sent; a paused project, an answer 402 (above the month) and a database that takes nothing any more each have their sentence; what was taken away makes room again within a day (Postgres clears up by itself, set to do it early for `frames`); what waits there stays below three fifths of what `about` names (300 MB on the free plan); the home gives a sign of life a few times each day, also on a day without changes.
- [ ] **Step 2: Run, implement, run.** Bytes go through this way as base64, a third more. **Commit:** `git commit -m "supabase, server: carry sealed pieces over a project of one's own"`

### Task 4c: Supabase: open lines, live rooms, and the month

**Waits for** Tasks 1b and 4b. **Files:** Create: `crates/server/src/carry/{line,pace}.rs`. Modify: both `over_supabase`, `supabase/carrier.sql` (the rule on `realtime.messages`). Test: the kit, `crates/server/tests/month.rs`. Messages are made up here; 9g brings the real ones.

- [ ] **Step 1: Write the failing tests:** a channel whose name doesn't stand in the table can't be joined; nobody can list names; somebody is taken out: the others are on the new channel within 5 seconds, and what goes there never reaches the old one, also if that one's line stays open; nothing of a room or a log's live step is kept in any table; `nl_first` gives each number once, 50 at the same moment; two who ask for the same thing get an order that all see the same; a line ends after a day in the middle of writing, and no letter is missing; more than 200 devices: the next one asks and says "a little later"; `the_month_of_the_table`, simulated for 2, 5, 25 and 100 people: messages, bytes and connections beside the table; at half of the month the pace doubles, and the page says so once; the home's own count and what a stand-in counted differ by less than 10%; 25 who write at once hear that this isn't live here; the brakes hold: never above four fifths of the messages a second that `about` names, none on a server of one's own.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "supabase, server: open lines and live rooms within a free month"`

### Task 5: A server of yours

**Files:** Modify: `crates/carrier/src/`. Create: `deploy/{Dockerfile,compose.yml,nonlinear-carrier.service}`. Modify: `ci.yml` (built and tested on Linux, both kinds of chip). Test: the kit, `crates/carrier/tests/on_its_own.rs`. **Interfaces, produces:** the program `nonlinear-carrier` with three settings: `CARRIER_FOLDER`, `CARRIER_PORT`, `CARRIER_KEEPERS` (a file with the fingerprints of the homes that may use it, one line each).

**Several homes may share one.** Each has only its own places, and whoever runs it learns no more than Cloudflare would.

- [ ] **Step 1: Write the failing tests:** the whole kit, on disk; killed 500 times in the middle of puts and exchanges, nothing that was answered is lost; the disk is full: refused in words, and it goes on when there is room; the clock jumps by a year; two homes on one carrier can't see, count or fill each other's places; the measure for each home is a setting, "none" at first; 10,000 wrong keys from one address don't slow the others down, and leave no row; it takes the caller's address only from the program in front; it calls nobody; an update keeps all places; it runs without rights, and only its folder can be written; its log has no place, address or size of a piece.
- [ ] **Step 2: Run, implement, run.** SQLite as in the core: WAL, `synchronous=FULL`, one writer.
- [ ] **Step 3: Three ways to start it,** each tried on a fresh Linux: the container with Caddy beside it (`compose.yml`, where one types only the domain and the fingerprint; without a domain only Nonlinears can use it), one file with systemd (also on a NAS with an ARM chip), and behind Tailscale. Caddy's license and documentation are read first. **Commit:** `git commit -m "carrier: run on a server of one's own"`

### Task 6: Straight to this Mac

**Files:** Create: `crates/app/src/straight.rs`. Modify: `crates/carrier/src/lib.rs`, `crates/server/src/carry/mod.rs`, `quit.rs`, `outside.rs`. Test: `crates/app/src/straight_tests.rs`, `crates/server/tests/straight.rs`. **Interfaces, produces:** `Straight { through: Through, port: u16 }`, `enum Through { Tailscale, MyNetwork { cert: Fingerprint }, Tunnel }`.

The carrier of Task 5 runs inside the app, on a port of its own. Its file is in no backup: bundles are made anew, and mail stays with its sender until the home has it (stage 2).

- [ ] **Step 1: Write the failing tests:** off, nothing listens; on, there is a second port, and no call of the server can be reached there: each is tried with every key there is, the window's too; with Tailscale and a tunnel it listens on `127.0.0.1` alone, with "my own network" only on the address that was picked; the certificate's fingerprint is in the invitation, and a false one is refused before a word is said; the network changes or the Mac sleeps: it says "Not reachable right now" and comes back; `tailscale` isn't there, isn't signed in, or has no certificates turned on: each has its sentence; Nonlinear runs `tailscale serve` only after a press that shows the whole command, and takes back only what it set itself; the one sentence about Tailscale comes when somebody picks it, and not before or again.
- [ ] **Step 2: Run, implement, run.** With "my own network" a phone works only if Task 3 says so. **Commit:** `git commit -m "app: let phones and people reach this Mac without anybody in between"`

### Task 7: Several carriers, and moving

**Files:** Create: `crates/core/src/carriers.rs`, `carriers.sql`, `crates/server/src/moving.rs`. Modify: `post.rs`, `crates/server/src/homes/ask.rs` (9f), `web/src/phone/`. Test: `crates/server/tests/moving.rs`. **Interfaces, produces:** tables `carriers(id, name, address UNIQUE, is_main, made_at, ended_at)`, `moves(id, from_carrier, to_carrier, began_at, ended_at)`, `moved(move_id, place, went_at, PRIMARY KEY(move_id, place))`; `projects.carrier_id`; a kind of sealed message, `Moved { what: MovedWhat, kind, address, place, door, cert }`, `enum MovedWhat { Carrier, Home { open_key, sign_key }, OneProject { .. } }` (the last two for Tasks 19 and 21); `WindowOp::{Carriers, AddCarrier, TryCarrier, MoveTo { carrier }, EndMove}`. Door keys stay in the Keychain.

- [ ] **Step 1: Write the failing tests:**
```rust
nothing_moves_before_the_new_one_was_tried()             // about, a place, a piece there and back, the app's files
both_work_until_everybody_is_there()                     // 25 homes that take part, each asleep at another time
what_was_put_into_the_old_one_after_the_move_still_arrives_once()
a_move_cut_off_anywhere_goes_on()                        // 200 hard stops, on either side
a_move_can_be_turned_round()                             // and those who had gone come back without pairing
a_moved_message_counts_once_and_only_from_the_home()     // repeated, old, and by the liar
a_private_address_waits_for_a_press_on_the_other_side()  // and an address of clouds' sign-ins is never called
a_phone_says_scan_once_and_sends_what_waits_first()      // its old copy can be read until then. With its app at a second place that stays, it follows by itself
from_cloudflare_to_supabase_and_back()                   // other limits: pieces are cut anew, and nobody notices but for the pace
the_old_one_is_emptied_only_after_a_yes_that_names_who_hasnt_moved()
the_old_one_is_gone_already()                            // nobody can be told: the page says so, and makes invitations anew for all with one press
a_project_with_a_carrier_of_its_own_stays_when_the_main_one_moves()
two_homes_with_different_carriers_share_both_ways()      // ten things, broken off at random
```
- [ ] **Step 2: Run, implement, run.** Expected: 13 passed. **Commit:** `git commit -m "core, server: move to another carrier without losing anybody"`

### Task 8: The page, the setup and the guides

**Files:** Create: `web/src/screens/preferences/how-it-gets-there/`. Modify: `web/src/screens/{project,preferences}/`, the setup of stage 13, `docs/hosting.md`. Test: `web/tests/how-it-gets-there.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes.
- [ ] **Step 2: Write the failing tests:** the five lines of each way are in sight without a press; a way that hasn't had its yes says "Not yet"; "Another one" takes an address, asks it what it can do, and says in words what won't work over it; how much of the day or the month is used, for Supabase as "about", or "This one has no limit"; each walk of this plan, left in the middle, after a restart, and gone on with; each step is green only after a check that really ran (Supabase: the project answers, the text was pasted and is ours, public access is off, a piece went there and back), and each way in which it can fail has its sentence and the one thing to try first; who has moved and who hasn't; "Try it" sends a piece there and back; keyboard, VoiceOver, 960 by 640, light and dark.
- [ ] **Step 3: The setup asks two things.** "Where do you want to see it?" with "Only on this Mac" (at first), "On my phone, too", "With other people". Only after one of the last two: "Where should it pass through?" Both of the first two work without Terminal: Cloudflare with the key that is used once, Supabase by pasting one text. "On my phone, too" offers Cloudflare first, because Supabase needs a second place for that.
- [ ] **Step 4: `docs/hosting.md`,** one part for each way: what you need, each step with what you should see, what it costs, who sees what, how to end it. Somebody who isn't a programmer tries the first one from the page alone. Then the carriers that others wrote: by whom, with which parts, and whether we have read them. **Commit:** `git commit -m "web, docs: choose how it gets to your phone and to other people"`

### Task 9: Prove it, attack it, and the yes *(for each way by itself)*

**Files:** Create: `docs/notes/carriers-results.md`. Modify: `docs/security/carriers.md`

- [ ] **Step 1: Before Tasks 4 to 7 are built,** 4b and 4c among them: the table "The attacks first" in full in `docs/security/carriers.md`, a part for each way, a test for each line. An agent of another model family names what is missing.
- [ ] **Step 2: Prove:** the points of "It works when", as far as they are built, 20 times each. With 2, 5 and 25 people, and stage 2's long day over each carrier.
- [ ] **Step 3: A fresh agent for each way,** then one of another family. *Server:* fill it, stop it, read another home's places, get out of the container. *Straight:* reach the server's door, act as the window, get in from a web page. *Supabase:* with only the public key, then with one door, read or fill another place, learn a channel's name, go on hearing after being taken out, use up the month; and as the owner of the project, learn more than the design admits. *Without Terminal:* get the key. *The kit:* write a carrier that passes and still cheats, and say what it gained. Only against copies on this Mac. Each finding: a failing test, the repair, the same attack again.
- [ ] **Step 4 (owner): Say yes to one page for each way.** Then a test copy first, and one full day. **Commit:** `git commit -m "docs: record what the attack on the carriers found"`

---

# Part three: where the data lies

### Task 10: Another folder or drive

**Files:** Modify: `crates/core/src/home.rs`, `crates/app/src/start.rs`, `web/src/screens/preferences/backups/`. Test: `crates/core/tests/home.rs`

- [ ] **Step 1: Write the failing tests:** moving to another folder is a copy that is checked, then a switch, and the old one stays until a yes; cut off anywhere there is one whole folder; the disk is away at the start: "Connect that disk", and nothing new is begun; a network drive is known as one, with SQLite's words, link and day, and what does work; "Use it anyway" does what Task 3 found; a folder that iCloud or another cloud's app keeps in step is no place for the running database: that is said as a fact, with SQLite's words, and a copy there is offered in its place (Task 11).
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, app: keep the data on another disk"`

### Task 11: Backups to a place of one's own

**Waits for** 1b's Task 17. Its address becomes the first place of Task 11b. **Files:** Create: `crates/server/src/backups_away.rs`, `crates/core/src/backup_lock.rs`. Modify: `jobs.rs`, the page for backups. Test: `crates/core/tests/backup_lock.rs`, `crates/server/tests/backups_away.rs` with a small stand-in that speaks S3 and can fail. **Interfaces, produces:** `lock(file, to: &PublicKey) -> LockedFile`, `unlock(..)`, HPKE of stage 2 in its base mode, in pieces; `RecoveryPage { key, made_at, what_to_do }`, shown once, to print or save.

- [ ] **Step 1: Write the failing tests:** what leaves is locked, and a marker word isn't in it, nor in a file's name; one changed bit, a missing piece, two pieces swapped, an older one in place of a newer: each is said; **on a Mac with nothing but the app and the recovery page the board comes back,** with its files; nothing is sent before the page was saved or "I have it" was pressed; the hourly backup never waits for it, and a day of failures is told; attached files go once; how many stay there, or for how long, is a setting of its own that begins with "For good"; only what we put there is taken away, and only after the newer one was checked; the key for the place is in the Keychain and in no backup.
- [ ] **Step 2: Run, implement, run.** With `object_store`: whatever speaks S3, and WebDAV. A NAS that shows up as a folder can be the second folder already. Not Litestream: it takes over when SQLite folds its log in, and our safe start rests on doing that ourselves. **Commit:** `git commit -m "core, server: send locked backups to a place of one's own"`

### Task 11b: Core: places

**Files:** Create: `crates/core/src/places.rs`, `places.sql`, `crates/wire/src/places.rs`. Test: `crates/core/tests/places.rs`. **Interfaces, produces:** tables `places(id, name, kind, address, locked, made_at, ended_at)` and `saves(scope, scope_id, kind, place_id, also, PRIMARY KEY(scope, scope_id, kind, place_id))`; keys in the Keychain;
```rust
pub enum PlaceKind { ThisMac, Folder, CloudApp(CloudApp), S3, WebDav, GitHub, Tool(i64), Rclone }      pub enum CloudApp { ICloud, GoogleDrive, Dropbox, OneDrive, Box }
pub enum WorkKind { Files, Documents, Attachments, Conversations, Backups }                             // conversations: stage 12 says how long
pub enum ForWhat { All, Project(i64), Issue(String) }
Store::where_to(&self, what: WorkKind, of: &ForWhat) -> Result<Target, CoreError>;                      // Target { main: Place, also: Vec<Place>, set_at: ForWhat }: the nearest one counts
```
- [ ] **Step 1: Write the failing tests:** "This Mac" is always there and can't be taken away; any number of others; the nearest counts, issue before project before all, for each kind by itself, and it says where it was set; a place that ended: its things stay there, new ones are saved here, and the owner is told once; an agent of one project doesn't learn of another one's places; backups and conversations in a cloud are locked, and unlocking is a choice; a folder inside of our own data folder is refused; one with a git repository in it, and a repository moved into a cloud's folder, have git's sentence once and go on after a press.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core: places where work is saved, for all, a project or an issue"`

### Task 11c: Saving so that nothing is lost

**Files:** Create: `crates/core/src/saved.rs`, `crates/server/src/places/{mod,folder}.rs`. Modify: `jobs.rs`, `files.rs`. Test: `crates/server/tests/saving.rs`. **Interfaces, produces:** table `saved(blob, place_id, their_name, hash, state, why, at, PRIMARY KEY(blob, place_id))`; `enum SavedState { OnThisMac, GoingUp, There, CouldntGoUp(Why) }`; `trait PlaceDriver { fn put; fn look; fn get; fn take_away }`.

- [ ] **Step 1: Write the failing tests:** it is whole and safe here before the first byte goes; 200 files with 20 breaks of the internet and 20 hard stops: each there once and the same, byte for byte; "There" is said only after a comparison, by the hash that the place gives, else by reading it back; the Mac is offline for a week: it waits, and says so; the place is full, its key is no longer good, its disk is away: each its sentence, and one line for the owner; something with that name is there already: both stay, the new one with a number, and it is said; somebody changed it there: that is a new version from outside, and ours stays; "Only in the cloud" takes the one here away only after the comparison, on its day, never with "Never", and it comes back when it is opened; a file of 10 GB goes up in pieces and holds nobody up; a link or a name with `../` leads nowhere outside.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server: save here first, then there, then compare"`

### Task 11d: The kinds of places

**Files:** Create: `crates/server/src/places/{cloud_app,s3,webdav,rclone}.rs`. Test: `crates/server/tests/places_kinds.rs`, with a stand-in for each. **One kind after the other,** each a pull request of its own: folders of cloud apps, S3 (with Task 11's client), WebDAV, GitHub (after stage 3), connected services (after the plan for tools), rclone last.

- [ ] **Step 1: Write the failing tests:** *cloud apps:* those that are on this Mac are found and offered, with the account's name if the folder has it, and none is asked to sign in; two accounts of one are two places; a file that is there by name only is seen as such and not fetched without need; what Task 3 found decides whether it says "In Google Drive" or "Handed to Google Drive"; the app isn't running: "Waiting for Google Drive". *S3:* the same tests against stand-ins for R2, Supabase, Backblaze and MinIO, and where a place gives no checksum, as Supabase, it is read back; the sentence "This key opens all storage of that project" at Supabase; what is free, how full it is if the place tells, and "Cloudflare can bill you above 10 GB" in sight when one adds it. *rclone:* found if it is there, else one sentence on how to get it; each file is one run without a shell; its standing service is never started; its own settings file is never read; for Google and iCloud the page offers the folder first and says why.
- [ ] **Step 2: Run, implement, run.** Prices and free parts are looked up again that day, and stand in one table in the code with day and link. **Commit,** once for each: `git commit -m "server: save work to <the kind>"`

### Task 11e: The pages, and agents

**Files:** Create: `web/src/screens/preferences/places/`. Modify: `web/src/screens/{project,issue,files}/`, `crates/wire/src/call.rs`, `crates/non/src/`, `brief_parts.rs`. Test: `web/tests/places.spec.ts`, `crates/non/tests/save.rs`. **Interfaces, produces:** `non save FILE [--to PLACE] [--issue ID]`, `non places`; `Op::{SaveTo { file, place, issue }, Places}`.

- [ ] **Step 1: Draw,** and get the owner's yes: `Places`, `AddPlace`, `ProjectSaves`, `IssueSaveTo`, `FileWhere` in its four states.
- [ ] **Step 2: Write the failing tests:** a project has one line in sight, "Files that agents make: This Mac", and by kind under "More options"; an issue has "Save to …"; each file has one quiet line where it is, with "Show in Finder" and "Open there"; "Whoever can open this folder can read them" stands once, where the folder is chosen. **Agents:** the brief names the place and the command in one line, and "put it in my Drive" works by the place's name; an agent saves, reads and changes in its project's places what was saved by Nonlinear, and nothing else there; a new place, a key and taking away are refused with who can do it, unless the owner gave that right; proof names the place; what is read from there is outside text. **In the cloud** (stage 10): what an agent made there goes home as an attachment, and from there to the project's place once the Mac is awake; code stays with GitHub.
- [ ] **Step 3: Run, implement as drawn, run. Then a short attack** by a fresh agent: talk an agent into saving something private where others see it; get at a key; write outside of a place; have a file taken away here that isn't there. **Commit:** `git commit -m "web, non: choose where work is saved, and say where it is"`

### Task 12: A copy in a database of one's own

**Waits for** 9e. **Files:** Create: `crates/core/src/copy_out.rs`, `copy_out.sql`, `supabase/copy.sql`, `crates/server/src/copy_out.rs`, `docs/copy.md`. Test: `crates/server/tests/copy_out.rs` against a real Postgres in CI. **Interfaces, produces:** a schema `nonlinear` with plain tables and names in place of numbers, and a line that says "up to"; `CopyOut { to: CopyTarget, what: Vec<CopyKind>, every: Every }`, `enum Every { AsItHappens, Hour, Day, OnlyWhenIPress }`; `trait CopyWriter { fn begin; fn put; fn end }`, with Postgres first and SQLite's language (Turso, a file) later; `Store::changes_for_copy(since: i64, what: &[CopyKind]) -> CopyStep`.

**At Supabase** it is a switch of its own, apart from the carrier: other tables, another key, and best another project, since free is two and 500 MB each. Before it goes on, one sentence: "Supabase can read this copy, and so can whoever opens it there." Somebody pastes `copy.sql`, which makes a user `nonlinear_copy` that may do nothing outside of this schema, and pastes back the project's address. Nonlinear made that user's password, and the text has only its scrambled form, because Supabase keeps what is typed there. The password of the project itself is never asked for. It goes over Supabase's shared way in, because the direct one has only the new kind of internet address (IPv6). Supabase's interface for apps doesn't hand the schema out; "Also for my apps there" is a choice of its own, in sight, with rules for rows that let only signed-in people of that project read.

- [ ] **Step 1: Write the failing tests:** after 300 random changes the copy says the same as the board, and the same as one made anew; a change is there within 10 seconds; "up to" and its rows are one step, so a reader never sees half; the database is away or paused for two days: it catches up, and nobody waits; no key, no folder of the Mac, nothing marked "Only me" and nothing that isn't ticked is in it; it touches only its own schema, and refuses one that somebody else filled; its user can read or change nothing else in the project; "Make it anew" puts right what somebody changed there, and a new version does it by itself; its certificate is checked, and one without a lock on the way needs a press; at Supabase with the public key alone nothing of it can be read; 100,000 issues: the page says how much of the 500 MB that takes before it begins; carrier and copy in one project: each can be switched off and taken away without the other.
- [ ] **Step 2: Run, implement, run.** Beside it: "This is a copy. What you change there doesn't come back", until Task 12b. **Commit:** `git commit -m "core, server: keep a copy in a database of one's own"`

### Task 12b: What is changed in the copy comes back *(a choice, off at first)*

**Files:** Create: `crates/core/src/copy_back.rs`. Modify: `supabase/copy.sql`, `crates/server/src/copy_out.rs`. Test: `crates/server/tests/copy_back.rs`. **Interfaces, consumes:** a program's key and its rights (9e). **Produces:** in the copy a table `wishes(id, table, row, field, was, wanted, by, at, answer, why)`, filled by a trigger; `Store::take_wish(&Ctx, &Wish) -> WishAnswer`.

- [ ] **Step 1: Write the failing tests:** off, a change there is put right and no wish is made; on, each wish is done once, also after a break, and what the home writes makes none; what stood there before is compared: if it moved on, nothing changes and the answer names both values; a wish may do only what the key's rights allow, and every rule of the board holds: no "Done" without its proof, no claim, nobody's right; a new row becomes an issue, a removed row goes to the trash only with that right; the text of it is outside text for agents, "from my database"; 10,000 at once wait and hold nobody up; the history says by which database user; switched off, what waits stays unanswered and is said.
- [ ] **Step 2: Run, implement, run. Then an attack and a yes of its own.** **Commit:** `git commit -m "core, server: take changes back from the copy"`

---

# Part four: the home on a server. A stage of its own

**How big, from reading the code of 2026-12-27.** `crates/core`, `crates/server` and `crates/non` have 42,000 lines and know nothing of windows, as the design wanted. Only `crates/app` (6,700 lines) is made for the Mac throughout, and it stays on the Mac.

| Place | What is made for the Mac |
|---|---|
| `core/src/home.rs`, `room.rs` | The everyday folder; the numbers for free room have other types on Linux |
| `server/src/downloaded.rs` | Apple's mark for downloads. Its name lacks what Linux asks for, so the call should fail there, and then no file is handed out (not tried) |
| `server/src/watch.rs` | One bit says whether a disk belongs to this Mac. **On Linux that bit means something else** (`relatime`), so a network drive would pass |
| `server/src/git.rs`, `non/src/follow.rs` | Goes around Apple's stand-in for `git`; hears when a program ends (there is another way for Linux, which no test has ever run) |
| `server/src/desk.rs`, the Keychain | 16 things that only a Mac can do, such as notices and the Finder; the keys. Tasks 15 and 16 |
| `ci.yml` | Every job for Rust runs on macOS |

**That is the small part.** The big one: whoever reaches `127.0.0.1` with the window's key is the owner, and the agents' folders, `git`, programs and sign-ins are where the board is. On a server neither holds.

### Task 13: The core on Linux *(with stage 10, which needs `non` there)*

- [ ] **Step 1: Write the failing tests** for each row but the last two, run on both systems, and turn on a job on Linux for `core`, `wire`, `server`, `non` and `proof`. **Step 2: Implement.** The proofs with the real programs run there too: one issue, 200 programs, one claim. `cargo test --workspace --exclude nonlinear-app --locked` passes on both. **Commit:** `git commit -m "core, server, non: build and pass on Linux"`

### Task 14: A design first

**Files:** Create: `docs/superpowers/specs/` one file, `docs/security/home-on-a-server.md`

- [ ] Read 9f, 10 and this part against the code by then. The attack first. **(owner)** A yes to the design. Below is what it has to settle, with my picks.

### Task 15: Who the owner is without a window

- [ ] **My pick:** the owner is a device, as a phone is one. At its first start the server shows one picture in its own terminal. Whoever scans it with a Nonlinear and compares the six digits is the owner. A second device needs the first one's yes. All lost: `nonlinear-server new-owner`, on the server itself.
- [ ] **Keys without a Keychain:** a folder that only this user can read. The page says: "Whoever runs this server can read everything on it, and these keys." A password at each start is a choice; then it doesn't come up by itself after a power cut. **Tests:** a key is never in the database or a backup; two who scan at once; an old backup brings no owner back.

### Task 16: How windows get in

- [ ] **My pick: the Mac's app is the window of another home,** over that home's own carrier with an open line. No new door, the same sealing, and people and phones come the same way. It asks for much more than a phone, so its calls are measured first. **Until then** the guide names a tunnel by `ssh`, for the owner alone: nothing to build, but it needs Terminal. **Not:** a page for browsers, which would put the owner's rights on the internet.
- [ ] **Tests:** every call of the window gives the same here and there; what only a Mac can do happens on the Mac of whoever pressed; the window says which home it shows; the line breaks and nothing is lost.

### Task 17: Agents and their folders

Agents run on the computer of whoever owns them. Their way in is stage 10's: `non` with a ticket. **New is a helper on the Mac:** the app starts programs, watches folders and runs `git` and `gh` there, and reports to the home. My pick: first without it, with hooks as in the cloud, then the helper as a task of its own. **Tests:** those of stage 10, with ten agents of three people on three computers. Above all, 1,000 times: one issue, one claim.

### Task 18: People

As 9f has it, with one more line before they join: "This board is on a server that <name> looks after. They can read all of it."

### Task 19: Handing the home over

**Interfaces, produces:** `HandOver { from, to, home_number }`. The home's number goes up with each handing over, stands in the database, in the keys and in each sealed message, and a lower one is refused.

- [ ] **Tests:** cut off at every step, there is exactly one home, or none, which is said and mended with a press; the old one opens to be read only, and "Bring it back" makes it the home again after the new one has stopped; an old backup that is started somewhere doesn't get a single message, because its number is lower; agents, phones and people go on without pairing, since address and keys come along; a claim that was live stays live; keys travel only sealed from one home to the other.

### Task 20: The attack, and the yes

- [ ] As Task 9, with Task 14's table. **(owner)** The yes, first with a test copy for a week. **Commit** in each task, last: `git commit -m "docs: record what a home on a server showed"`

---

# Part five: other homes, over the same line. After 9f

### Task 21: When a project gets another home, or its home is gone

**The pages and rules are 9f's** (its Tasks 10e and 13d). Here is the road under them. **Files:** Modify: `crates/server/src/moving.rs`, `crates/server/src/homes/ask.rs`, `carriers.sql`. Test: `crates/server/tests/new_home.rs`. **Interfaces, produces:** `MovedWhat::OneProject { new_home, open_key, sign_key, agreed: Signature }`, signed by the old home **and** by the new one; `GoneHome { home: i64, silent_since: Ms }`.

**For good.** The new home makes a log and doors for everybody who had a share, at *its* carrier, and hands the message to the old one, which passes it on over the old log. So nobody pairs again. But the new home is another person, who can read what they write from then on: each one sees "This project lives with Person B now" and joins with one press. **A home that never comes back** can sign nothing, and its carrier may be gone, too. Then only what is here counts: whoever was allowed to keep a copy may make it their own, and one of them invites the others anew. Nobody becomes the home of the others by themselves.

- [ ] **Step 1: Write the failing tests:** a message that only one of the two signed does nothing; from Cloudflare to a home at Supabase; cut off at 50 moments, there is one home, never two and never none; whoever was asleep for a month finds the message, as long as the old carrier is there, and else "This home hasn't answered since", after 30 days, a number of one's own, or never; whoever doesn't join keeps the state of that day as "ended", and sends nothing to the new home; claims end with a handoff before it goes; two who each made it theirs have two projects, and each says so; the old home comes back after that: it changes nothing here; a false "gone" by the carrier, which only holds back, offers nothing without the home's tick from before.
- [ ] **Step 2: Run, implement, run.** Attacked with 9f's Task 13d. **Commit:** `git commit -m "server: carry a project to another home"`

### Task 22: A model of mine for somebody else, over the same line

**Waits for** stage 12's own models, and Task 1b. Today such a model can be reached from another computer only by an open port. **Files:** Create: `crates/server/src/lent.rs`, `crates/core/src/lent.rs`, `lent.sql`. Modify: stage 12's list of models. Test: `crates/server/tests/lent.rs`. **Interfaces, produces:** table `lent(id, person_id, model, a_day, until, made_at, ended_at)`, where `a_day` and `until` can be none; `LentOp::{Models, Ask, Stop}` as mail, the answer as sealed messages on the line, only for the one who asked. To stage 12 it is one more engine on another computer, "On Person A's computer".

- [ ] **Step 1: Write the failing tests:** nothing is lent before a press for one person and one model; only words go there and come back: no tool, no file, no folder of the lender; the answer comes piece by piece, two bundles a second at first, and none is missing after a break; "Stop" ends it at the lender within a second; it stands in the lender's line for that computer (stage 12), behind the lender's own chats, any number of people; the day's measure: a number or none; the lender sees who uses it and how much, and by a choice of the borrower's never the words in a log; the lender's Mac sleeps: "Person A's computer isn't there right now"; the borrower's page always says "Person A's computer reads what you write", the lender's "It uses this Mac's memory"; a long talk of 200 KB goes in pieces; what it takes of a day or a month stands beside it, and at Supabase the page says that "Straight to this Mac" is better for this; no model of a company's account can be lent this way.
- [ ] **Step 2: Run, implement, run. Then an attack and a yes of its own.** **Commit:** `git commit -m "core, server: lend a model to somebody over the sealed line"`

## The screens that have to be drawn

`Places`, `AddPlace`, `ProjectSaves`, `IssueSaveTo`, `FileWhere`. Supabase: its six steps, paused, the month nearly used, the copy with its sentence. "How it gets to your phone and to other people" in all its states, each way step by step, moving (also on the phone), "What hangs on the makers", the setup's two questions, the place for backups with the recovery page, another folder, the copy, later the home on a server.

**For later:** a carrier for Firebase; a home on Windows; the copy in Turso; a native app for the phone, which could keep its key through a move.

## Read for this plan, on 2026-12-27

Pages were read through a tool that sums up, so **read again what a task rests on before it begins.** The code was read directly.

- **`workerd`:** `README.md` and `src/workerd/server/workerd.capnp` in `github.com/cloudflare/workerd`; `workerd.dev/docs/` with `limitations/`, `cloudflare-compat/`, `security/`, `services/durable-objects/`; `developers.cloudflare.com/changelog/post/2026-12-03-workerd-self-hosted-durable-objects/`.
- **Cloudflare,** `developers.cloudflare.com`: `/durable-objects/platform/pricing/`, `…/limits/`, `/durable-objects/best-practices/websockets/`; `/workers/static-assets/direct-upload/`, `/workers/configuration/multipart-upload-metadata/`, `/workers/platform/deploy-buttons/`; `/fundamentals/api/reference/permissions/`.
- **Supabase:** `supabase.com/pricing`; `supabase.com/docs/guides/` with `realtime/authorization` (rules are asked when joining), `realtime/broadcast`, `realtime/protocol`, `realtime/settings`, `realtime/limits`, `platform/manage-your-usage/realtime-messages` ("one message sent plus one message per subscribed client"), `…/egress`, `platform/free-project-pausing`, `platform/database-size`, `platform/personal-access-tokens`, `api/securing-your-api`, `getting-started/api-keys`, `auth/auth-anonymous`, `auth/signing-keys`, `database/connecting-to-postgres`, `storage/s3/authentication`, `storage/s3/compatibility`, `self-hosting`; `supabase.com/changelog/29633…` (pages only with a domain); `postgrest.org/en/v12/references/api/cors.html` (which headers a page may send); `github.com/supabase/supabase-js`.
- **Places:** `git-scm.com/docs/gitfaq`; `support.google.com/drive/answer/12178485`; `help.dropbox.com/installs/macos-support-for-expected-changes`; `rclone.org` with `/drive/`, `/iclouddrive/`, `/s3/`, `/rc/`, `/licence/`; `developers.cloudflare.com/r2/pricing/`, `/r2/get-started/`.
- **Other services:** `deno.com/blog/cloudflare`, `deno.com/deploy/pricing`; `firebase.google.com/docs/firestore/quotas`; `render.com/docs/free`; `docs.turso.tech/features/embedded-replicas/introduction`.
- **SQLite:** `sqlite.org/useovernet.html`, `/wal.html`, `/howtocorrupt.html`. **Litestream:** `litestream.io/how-it-works/`.
- **The way in:** `tailscale.com/pricing` and `/terms`, `/kb/1312/serve`, `/kb/1153/enabling-https`; `caddyserver.com/docs/automatic-https`; `developer.mozilla.org` on secure addresses.
- **Not found or not read:** the limits of Val Town, PartyKit and ntfy.sh; whether places for S3 want a card; Caddy's license; Apple's pages on notices and on the mark for files that went up, whose text our tool didn't get; where OneDrive and Box put their folders; whether R2 wants a card.

