# Where it runs. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everybody hosts for themselves, any number of people take part, and nothing runs through an account, a server or a key of the people who make Nonlinear.

**Architecture:** What lies between a Nonlinear and its phones and people is a *carrier*: a program at some address that keeps sealed pieces and passes them on, and can read none. All do the same seven things, called `carry/1`. We ship three: the program at Cloudflare from stage 2, tables and functions in a Supabase project, and a small program in Rust that runs on a server of one's own and also inside the app. A set of tests, the kit, decides what is a carrier. The board stays one SQLite database with one writer, on this Mac or later on a server.

**Tech Stack:** That of stage 2, and axum, tokio and rusqlite as here already. For open lines `tokio-tungstenite`, as in 9f.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.2, 2.4, 2.8 to 2.10 and 2.13, and what the owner asked for on 2026-12-27. **What was Tasks 10 to 12b is a plan of its own now, with the same numbers:** [Where work is saved](2026-12-27-where-work-is-saved.md). Its first tasks go before [stage 2](2026-12-26-stage-2-the-phone.md) and changes that plan. [9f](2026-12-26-stage-9f-people-and-security.md), stage 9g (writing in the same page at the same time), [10](2026-12-26-stage-10-cloud-agents.md) and stage 13 use it.

**In plain words, for the owner:** nobody who uses Nonlinear needs you, your Cloudflare account or a server of yours. Each person picks where their own things pass through: their own free Cloudflare account, their own free Supabase project, a small program on a computer of theirs, or straight to their Mac. Whoever only takes part just needs an invitation. All of these ways carry only locked pieces. Later the whole Nonlinear can live on a server, too.

# To read out

| Question | Answer |
|---|---|
| **Who hosts what?** | Your board: your Mac. What goes to your phone and to other people: a carrier that you picked, in *your* account or on *your* computer. Their boards: theirs. Agents: on the computer and the plan of whoever owns them. Notices on an iPhone: Apple |
| **What does it cost?** | Cloudflare and Supabase: nothing on their free plans. At Cloudflare about 500 people who mostly read fit into a free day, by 9f's reckoning. At Supabase 100 fit, but they see changes every few minutes instead of every second. A server: what the computer costs; for phones and browsers also a domain, or Tailscale. Straight to this Mac: nothing. Nonlinear itself: nothing |
| **What does somebody need who only takes part?** | An invitation, and a Nonlinear or a browser. No account anywhere. One exception: if you chose "Straight to this Mac" through Tailscale, they have to be let into that network |
| **Which ways come first, and in which order?** | **1.** Your Cloudflare account, with stage 2. **2.** Your Supabase project. **3.** A server of yours. **4.** Straight to this Mac. Then others, by the kit |
| **What is different at Supabase?** | It can't hand out the phone's app, so a phone needs a second place for that. It is paused after a week in which nothing came. A copy of your board in a real database is a switch of its own there, in the plan "Where work is saved" |
| **How big is the server without a window?** | Getting the core onto Linux is small: nine places in the code, and a check on Linux with every change. The rest is big, about as much as the first half of 9f: who the owner is without a window, how windows get in, and agents on another computer than the board. Judged from reading only |
| **What hangs on the makers?** | The download and new versions, Apple's signature, one small public file for signing in at some services, and where a report goes. Each has a way around it. The table is below |

# The short design

## The words

**Carrier:** what passes sealed pieces on. A page never calls it that. **Home:** the Nonlinear that has the board and decides. **Place:** a box, a log or a room there. **Door key:** a random key to put into a place or take from it. It opens no text.

## What you get

**In Preferences: "How it gets there"** ("How it gets to your phone and to other people"). *(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): sits under **Phones and people** in Preferences' grouped left list once Preferences passes six sections, waiting for the owner; "What hangs on the makers" sits on `New versions` under **This Mac**; and Task 22's lent models sit under `Crew and accounts > Your own models`.)* First "Only on this Mac", then the ways, each with these five lines in sight:

| | Your Cloudflare account | Your Supabase project | A server of yours | Straight to this Mac |
|---|---|---|---|---|
| **Costs** | Nothing on the free plan | Nothing on the free plan | What the computer costs. For phones also a domain, or Tailscale | Nothing |
| **Works** | Always | Always, but it is paused after a week without this Mac. One press at Supabase wakes it | While it is on | While this Mac is awake |
| **Who sees what** | Cloudflare: locked text, its size, when, and from which internet address. Not a word | Supabase: the same | Whoever runs that computer: the same | Nobody in between. With Tailscale, your Mac's name there gets into a public list |
| **What they could still do** | Whoever has the account can put a false app in front of phones and browsers | Nothing of that kind: the app comes from another place, and whoever has *that* can | As at Cloudflare | Only somebody on this Mac can |
| **If it is gone** | Your work is on your Mac. Phones keep what they had. You set up another one | The same | The same | Phones keep what they had, until your Mac is awake |

"Another one" stands last: a carrier that somebody else wrote.

**One project can have a way of its own.** The owner's phones always use the main one. **All of it mixes:** Person A on a Cloudflare account, Person B on a server at home, each taking part in the other's things.

**It works when:**

1. Every carrier that we ship passes the same kit, Supabase too. So does a program that somebody else writes from `docs/carrier.md` alone.
2. The finished program holds no address that isn't on our list with its reason. With nothing set up, it calls nobody, and no carrier is filled in beforehand.
3. Two homes with different carriers share ten things both ways, broken off at random, and lose nothing.
4. A home moves to another carrier while 25 people take part. Everybody with a Nonlinear follows without pairing again, and nothing is lost or done twice.
5. A marker word is nowhere in what a carrier stores, receives or writes down.
6. Somebody who has never opened Terminal puts up their own carrier, at Cloudflare or at Supabase, and shares something over it.

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| **Whoever runs a carrier** (Cloudflare, Supabase, a friend) | Read, change, repeat, swap, hold back, keep yesterday's | Stage 2's sealing and order | Holding back. The numbers don't go on then, and "last heard" says since when |
| The same | **Put another app in front of a phone or browser** that loads it from there | The home compares the files each hour. A Nonlinear loads no app from a carrier, only sealed pieces | Stage 2's hole, with every carrier that hands out the app. It stands beside each choice |
| A stranger with the address | Use up a free day, or fill the disk of a server | First the shape, then the door key. A stranger can store nothing. A server has a measure for each internet address, and one for all strangers | At Cloudflare a day without news. At home a slow line |
| A stranger at a server of one's own | Get from there into the network at home | One small program: no shell, no files but its own, it calls nobody. In the container it has no rights and one folder to write in | A hole in the system or in what stands before it. Keeping a server mended is work |
| **Somebody with the public key of a Supabase project.** Each one who takes part has it | Read or fill the tables; take up the 200 open lines | The tables answer nobody directly. The functions show and take only what fits the door key. The live channels have names that can't be guessed | All lines can be taken up by somebody who was let in once. The way out is a new public key there, which everybody gets by a sealed message |
| Somebody who takes part over Supabase | Send without end. Above 100 messages a second, counted for the whole project, Supabase closes the lines of all | The home counts, and gives the thing a new channel without them. **That alone doesn't stop them:** Supabase asks its rules only when somebody joins, so a line that is open can go on sending into the old channel. So the page names it and offers "Close all lines": at Supabase, under *Realtime*, settings, "Enable Realtime service" off, save, on again, save. By its own page that disconnects everybody. Whoever comes back is asked anew, and the old channel lets nobody in | Until the owner presses that, live lines can break again and again. Nonlinear can't press it, because it has no key for the project. Meanwhile everybody asks, slower, and nothing is lost |
| Whoever changes something in the same Supabase project | A rule of theirs that opens our tables | The page looks each day whether tables, rules and functions are as we made them | Whoever has the project can do everything there. What they get is locked text |
| Somebody in the same network | Try the Mac's door | "Straight to this Mac" opens the **carrier's** door, never the server's. The server keeps `127.0.0.1` and its check of `Host` | The carrier's small surface, with an attack of its own |
| Somebody who sends a false "we have moved" | Lead 25 people to an address of theirs | Only the home can seal it. The new address goes through the check of webhooks (9e, `where_to`), and a private one needs a press | Nothing known |
| **Whoever wrote a carrier for others** | Hide something in it | The kit shows that it works, not that it is honest. So none is trusted with a word, and our list says who made it and whether we have read it | It learns sizes and times, and can serve a false app |
| **Whoever runs the server with the home** | Read and change everything | Nothing. There the board lies open, as on a Mac | All of it |

## How it works

1. **The interface is what a carrier does, and not a plug-in in the app,** because phones and other people's Nonlinears speak to it too. They get its address and kind in the picture or the invitation. Most speak `carry/1` over plain web addresses. **Supabase is the one exception:** nothing of ours can run there all the time, so our side speaks its language, on the Mac and on the page. An older Nonlinear says "This needs a newer version".
2. **A carrier says what it can do.** `about` lists its parts: `box` (must be there), `app` (hands out the phone's app), `wait` (holds a request until something is there), `log` (one for each shared thing, written once, read by any number), `line` (one open connection for each device), `room` (passes messages on and keeps nothing). What is missing has a slower way: without `line` one asks, without `log` each person gets a box. Without `room` nobody can write in the same page live, and it says "Not over this one".
3. **It says its limits, too:** the biggest piece, how much may wait, how many places and lines, and what a day or a month has, of which kind. "None that I know of" is an answer. **No such number stands in the interface or in the app.** The Mac cuts its pieces and sets its pace by them: one pure function finds the shortest time between two steps with which the month lasts.
4. **A log and its doors.** Only the home writes there. Each person has a door key of their own to read it. To take somebody out, the home removes that door and makes a new key for the thing. The carrier doesn't note who has read how far, so a reader costs no row. Sealing and signing a log is 9f's.
5. **Everything of one home is one:** boxes, logs, lines and rooms share one object at Cloudflare, one project at Supabase, one file on a server, because the free time awake at Cloudflare is only enough for one (9f).
6. **Boxes stay** for the owner's phones, for mail to the home, and for cloud agents.
7. **Lock on the way** (`https`). Without it a phone has no camera, no app that opens without internet, and no notices. Cloudflare has it. A server gets it from a program in front that fetches certificates, such as Caddy, or from Tailscale. Between two Nonlinears one made at home is enough, because the invitation holds its fingerprint.
8. **Moving to another carrier.** The new one is tried first, then both work side by side. Each one who takes part gets a sealed "We have moved" with the new address and door key. A Nonlinear goes there by itself. The page counts them, and the old place is emptied after a yes.
   **Phones and browsers can't follow by themselves.** Their key can't be copied out, and belongs to the address that the app came from. So each scans once at the new address, after it has sent what still waits. **Two ways around it:** a domain of one's own, which costs money, or an app that lies at a second place, as with Supabase. Then the address stays, and what is behind it changes.
9. **One home at a time,** or two agents could have the same issue. Moving the home is a handing over: the old one stops and makes a last backup, the new one checks it, and only then says that it is the home. The old folder opens to be read only.

## Supabase, in full

**The tables** lie in a schema of their own, `nonlinear_carrier`, that Supabase's interface doesn't hand out. Seven functions stand in front of them: `nl_about`, `nl_place`, `nl_empty`, `nl_exchange`, `nl_after` and `nl_put`, which are the calls of `carry/1`, and `nl_first`, which hands out the next number in a room. They run as a role `nl_carrier` that can do nothing else and for which the rules on rows hold as well. So each door is checked in one place, by the database.

| Table | Holds | The home's door | A door that may take | A door that may put | Everybody else |
|---|---|---|---|---|---|
| `home` | the hash of the home's door key, the plan (Free, Paid, my own server), our version | reads; changes the plan | nothing | nothing | nothing |
| `places` | place, kind, until when, closed | all | its own line | its own line | nothing |
| `doors` | place, hash of the door key, take or put | all | nothing | nothing | nothing |
| `frames` | place, direction, series, number, piece, `fresh`, the locked bytes, when | all | reads those of its place that go to it | adds one to its place, toward the home, any new mark above what the home has taken, within the size limit | nothing |
| `channels` | place, the live channel's name (32 random bytes), since when | all | the name for its place | the same | nothing |
| `turns` | place, turn, the last number, and for each door the random id of its last question with the number that it got | all | asks for the next number in its room | the same | nothing |
| `realtime.messages` (Supabase's own) | only the rule who may join a live channel | whoever knows a name that stands in `channels` may listen and send | the same | the same | nothing |

`nl_exchange` follows `docs/carrier.md`. It takes turns across places for each home and remembers the last place served. It releases each mark in `send_again` without raising the mark in `taken`. The same frame count limit applies both ways. Only the home gets its places' counts for today from `nl_about`.

**How a device shows who it is.** Three things, as at every carrier: the project's public key, which is no secret and only leads to the door; its *door key*, handed over inside each call and never in an address, of which the database has only the hash. The function puts it where the rules on rows read it, for this one call; and the sealing and signing inside, which only the home and the others judge. **Nobody signs in at Supabase,** and Nonlinear never has the project's secret key.

Not in a header: a page may only send those that a list allows, and by PostgREST's own page ours isn't on it. Not by Supabase's sign-in without a name: that is a second kind of account, and they pile up. Not by passes that the home signs: their key would open the whole project.

**Open lines and live rooms.** One line for each device, joined to a channel for itself and one for each log and room that it may see. The messages go through and are kept nowhere. **Supabase asks its rules only when somebody joins.** Whoever is taken out would go on hearing, so the thing gets a new channel. **The order counts:** first the home sends nothing more into the old one and tells the others, sealed and each in their own box, to stop there. Then it closes the old name and gives the new one to whoever has said "stopped". Only on the new channel does anybody send again. Until all who had a line have answered or their line is gone, the page says "Being taken out" with who is missing, and not "Taken out": what a device writes that hasn't heard of it yet, the one who leaves could still hear. "Close all lines" ends that at once. A line ends after a day and begins again by itself.

**"Allow public access" is off,** so only names that stand in our table open. *If such a channel doesn't open without a sign-in (Task 3),* there is no live line at Supabase at first: everybody asks, as above 200 lines, and a live room says "Not over this one". Beside it stands the choice to turn public access on. Then the secret name alone guards a channel, nobody can listen in without it, but whoever has the project's public key can open channels of their own and use up the month for all.

**What it can't do, and what happens then:** it gives messages in a room no common number. 9g needs one for two things: who may begin a live text, and which of two who move the same thing came later while the home sleeps. For these the sender first asks `nl_first`, and sends the number along. **Who asks again gets the same number:** each question has a random id of its own, and the same id is never given a second number. A door has one question open at a time, so its last one is enough to keep. So an answer that was lost makes no second message. **A number only compares two, and nobody waits for one that is missing.** Of two moves the higher number counts, in whatever order they arrive, and a lower one that comes later changes nothing. Who has the lowest number begins the text; if nothing comes from them for 10 seconds, the others may ask for a new turn. Nobody is shut out by that: whoever was slow just begins in the next one. A number whose sender went away is a gap that no one notices. When the home is awake again, its state counts for all. Letters need none. It can't hold one sender to a measure, and it doesn't say how many are sending: the home does both, and while it sleeps each one counts in their own room. Nobody tells us how much of the month is used, so the home counts, and the page says "about". Above 200 open lines the next one asks every 15 seconds. Pages are sent as plain text without a domain, so **the phone's app comes from a second place** (Task 4d): the owner's Cloudflare account, for the files only, which cost nothing there, or any other place where they can put files. With that a phone needn't be paired again when the carrier changes, because its address stays.

**Paused after a week.** Supabase counts "a few user requests to the database each day" as enough, and the home's sign of life is that. So it only happens when the Mac was off that long. Then the page says "Supabase has paused your project. Press *Resume project* there", with the link, and nothing is lost for a year.

**A month on the free plan:** 2 million messages, counted once sent and once for each who gets it; 5 GB going out; 500 MB in the database; 100 messages a second, as an average over a minute; a channel above it is closed. Reckoned for 30 days in which everybody looks for 8 hours and something changes all the time, a step of 4 KB:

| | A step every | Messages of 2 million | Going out of 5 GB |
|---|---|---|---|
| The owner's two phones, looked at 4 hours each | 10 seconds | 9% | 8% |
| 5 people | 8 seconds | 32% | 48% |
| 25 people | 40 seconds | 28% | 48% |
| 100 people | 2 minutes 40 | 27% | 48% |
| 5 of them write 200 changes a day each | | 6% | 7% |

**What goes out is used up first,** and the time between two steps gives way, never a step. A file of 6 MB takes 8 MB each time that somebody opens it, so about 600 a month. What goes along at first is 5 MB for each log there, not 20. **Writing live in the same page** takes the most:

| Writing at the same time, one of them at the home | Everybody sends every | Hours in a month |
|---|---|---|
| 2 | half a second | 69. With ten a second it would be 14 |
| 5 | half a second | 8 |
| 5 | second | 16 |
| 25 | 12 seconds | That isn't live any more. The page says "Take turns, or use Cloudflare for this" |

**Without Terminal:** six steps, one text that is pasted, no secret key. See "The walks". A new version of ours is the same text again. Under "More options": a key that is limited to this one project, used once, as for Cloudflare.

**Supabase on a server of one's own** (Docker, at least 4 GB of memory) is the same, without a month and without a pause.

## Choices

**Supabase's own client, or ours?** On the page Supabase's own `@supabase/realtime-js` for the open line (MIT), because that language is theirs to change. The seven functions are plain calls. For Rust its pages name no client, so there a small one of ours over `tokio-tungstenite`.

**One program for Cloudflare and for a server, or two? Two.** Cloudflare's own runtime `workerd` is open (Apache-2.0) and could very likely run stage 2's program on a server. But by its makers' pages keeping data on the local disk is "EXPERIMENTAL; SUBJECT TO BACKWARDS-INCOMPATIBLE CHANGE", and so is handing out files. And "Straight to this Mac" and the home on a server need a carrier inside our program anyway. So a small one of our own in Rust does all three, and the kit holds it, Cloudflare's and Supabase to the same behavior. `workerd` stays in the guide with "Not tried yet. It may not work"; Task 3 tries it.

**Others,** by the kit: Firebase's free numbers are enough for two phones, but whether door keys can be checked there wasn't looked at. Render sleeps after 15 minutes on its free plan. Deno Deploy is still open and closes in April 2027, by its own page (read again on 2026-12-28, UTC), so nothing new is built on it.

**A phone straight to the Mac: how the lock gets there**

First **Tailscale's `serve`:** a real certificate, and it hands on to a port on `127.0.0.1`, so nothing of ours listens on a network. It takes its app on each device, its free plan is for up to 6 users and "only suitable for non-commercial use", and the Mac's name gets into a public list. Under "More options": **a certificate made at home,** which works between two Nonlinears, and for an iPhone only if the trial says so; and **a tunnel,** such as Tailscale's Funnel, where everybody can try the door.

**Cloudflare without Terminal** *(decided)*. The owner makes a key there and pastes it once. For that moment Nonlinear holds a key that may change every program in that account, because Cloudflare has no narrower one. So: an account with nothing else in it, the shortest time, used once, never saved, and a link to delete it. Terminal stays beside it. Not Cloudflare's "Deploy" button: it builds from *our* repository.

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

# What only the owner can decide

**Nothing is open.** Decided on 2026-12-27:

| | |
|---|---|
| The order of the ways | Cloudflare, Supabase, a server of yours, straight to this Mac, then others by the kit |
| A key for Cloudflare | Nonlinear may take one, once, and never saves it. Terminal stays beside it |
| After a move | A phone scans once more, unless the address of its app stays. The page says so before the press |
| The phone's app with Supabase | It lies at Cloudflare, files only, or wherever else somebody can put files |
| The home on a server | A stage of its own, after 10 and the first half of 9f. The check on Linux comes earlier |
| A finished container | Yes, in this project's name, with the guide to build it beside it |

**What only the owner does:** a yes for each way by itself, with what its attack found (Tasks 9 and 20), and one to the design of the home on a server (Task 14). Until then that way says "Not yet".

# What can be set

The first choice is in bold. "Folded" means under "More options". **What costs money or gives rights is in sight, also while it is off.**

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| How it gets to your phone and to other people | **Only on this Mac** / your ways | The five lines of each way | In sight | 8 |
| For this project | **As everywhere** / another way | The same | The project, in sight | 8 |
| Straight to this Mac, through | **Tailscale** / my own network / a tunnel | "Whoever is in that network can try the door." A tunnel: "Everybody can try this door." | In sight | 6 |
| Your plan at Cloudflare, at Supabase | **Free** / Paid | Paid: "Cloudflare can then bill you." Every way works without a card and without paying, and no first setting ever costs anything; whoever wants to pay a company for more may, after a press that names what is paid for | In sight | 8 |
| Live lines at Supabase, only if they don't open without a sign-in (Task 3) | **No, ask** / Yes, with public access on | "Whoever has the project's public key can then use up your month." | In sight | 4c |
| How much of it Nonlinear may use, in two steps | **From half on slower; from 70 percent on the Mac and the phone say so, and the rest is kept for questions that wait** / other shares / no end | "It may stop until the next day." At Supabase: "until the next month" | Folded | 8 |
| How long this Mac waits for an answer of this carrier | **10 seconds** / longer / no end | "With a longer time you hear later that it isn't there." | Folded | 8 |
| The old way after a move | **Until I empty it** / after a number of days | "Who hasn't moved by then needs a new invitation." | Folded | 7 |

# The build plan

## The walks

The form and the page are stage 2's Task 10b. A step has a check that changes nothing and costs nothing, and a green tick only after it worked. The last way to fail is always "other", with the service's own words. All walks here stand in the chapter "Your phone". **`Connection::OnlineCopy` becomes `Carrier(CarrierKind)`,** with Cloudflare as its first kind, so each connection is there once; `PhoneApp` is new. That enum is made in stage 13's Task 1, and stage 2's Task 10b sorts it with matches that have no "else". So whoever adds a kind changes all of it in the same pull request: the enum, `walk_of`, the tests `every_connection_is_sorted` and `every_connection_has_a_walk_or_says_who_owes_it`, and what stage 13 has built on it (`LEAVES`, `how_set_up.rs`). Task 4c does it for `Carrier`, with Cloudflare and Supabase; 4d adds `PhoneApp`; 5 and 6 add their kinds of carrier. The phone's walk gets these ways as other choices in `first`: `[["cloudflare", "cloudflare-terminal", "server", "straight-tailscale", "straight-home", "straight-tunnel", "phone-app"]]`. `phone-app` has `first: [["supabase"]]`.

**`cloudflare` and `cloudflare-terminal`** (brought by stage 2's Task 10c, with the checks of Task 4 here):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| Sign in, or make an account. Turn on two-factor sign-in, and don't stay signed in there on the phone | You say so | A mail has to be confirmed first. Look into the mail |
| Make a key; the form is filled in | You say so | The form is empty, because Cloudflare changed a word. Choose "Workers Scripts, Edit" by hand |
| Paste it | Cloudflare says that it works, and for which accounts | A letter is missing at its end. Copy it again |
| "Put it up" | Each call's answer | The account has no address yet. Nonlinear makes one |
| Nothing: looked at from outside | No answer without a key, the headers, the files byte for byte, a piece there and back | A new address isn't there at once. It goes on looking |
| Delete the key | You say so | Forgotten. It ends by itself on the day that was chosen |
| *Terminal, 2.* Forget other sign-ins, then sign in with Cloudflare's tool | You say so | Node isn't there. The button leads to it |
| *Terminal, 3.* Ask the tool whose account it is | You say so | It is another account. Sign out, and once more |
| *Terminal, 4.* Put it up, with the two values that Nonlinear shows | You say so | The account has no address yet. The tool asks for a name |
| *Terminal, 5.* Paste the address, sign out | The address, from outside as above | The address of the page was pasted. The right one ends in `workers.dev` |

**`supabase`** (Tasks 4b and 4c):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. *New project:* a name, a region near you, a password that Nonlinear doesn't need | You say so | Two free projects are there already. Pause one, or take the one you have |
| 2. Paste the project's address and its *publishable* key | The project answers with them | The secret key was pasted. It is refused before it is sent, and the page says which one it is |
| 3. "Copy the text", *SQL Editor*, paste, *Run* | `nl_about` answers, with our version and the hash of this home's door | It was pasted by halves, or without *Run*. The same text again does no harm |
| 4. *Realtime*, settings: "Allow public access" off | A channel that isn't in our table can't be joined | It is still on, because it wasn't saved. If Task 3 says that lines don't open this way: the choice from "What can be set" stands here |
| 5. Nothing: a piece there and back, by the table and by the open line | The piece | The line doesn't open in this network. It goes on without it, slower, and says so |
| 6. "On my phone, too?" opens the walk `phone-app`, or "Later" | Its last step | |

**`phone-app`** (Task 4d):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. At Cloudflare, or at another place of mine | The choice | |
| 2. *Cloudflare:* the steps of `cloudflare`, but only files go up. *Another place:* "Show the folder", put what is in it there | As there, or you say so | The place renames files or adds a page of its own. Put them there as they are |
| 3. Paste the address | It has the lock, each file is byte for byte ours, and the list of allowed addresses names this carrier | Without a lock, or in a folder below the address. It says which file differs |

**`server`** (Task 5):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Which computer: with a container program, a plain Linux, a NAS | The choice | |
| 2. Who should reach it: Nonlinears only, or phones and browsers too. For these a domain that leads there, or Tailscale | The name leads to an address | The name is new and isn't known everywhere yet. Wait, it goes on looking |
| 3. Copy the text (with the hash of this home's door), save it there, start it | You say so | The port is taken. Another one is in the text's first line |
| 4. Paste its address | It answers as a carrier, the version, the parts; the certificate | Not reachable from here: the router doesn't let it through. The page names the two ports |
| 5. Nothing: a piece there and back, then stopped and started once by you | The piece is still there afterwards | It keeps its folder inside the container. The line for it is shown |

**`straight-tailscale`, `straight-home` and `straight-tunnel`** (Task 6):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| *Tailscale:* 1. On this Mac and signed in | Its own program says so | Installed, but not signed in |
| 2. Certificates on, on its page | It can make one for this Mac | Not switched on for the whole network. The button opens that page. It says that the Mac's name gets into a public list |
| 3. "Turn it on": one press, the whole command is shown | Its address leads to the carrier's door, and to no other | Something else uses the address already. It is named, and nothing is changed |
| 4. Tailscale on the phone, or on the other person's computer | The first request from there | It is signed in to another network |
| *At home:* 1. Which network, and "Turn it on" | A request to this Mac's own address there | The Mac asks whether Nonlinear may be reached. Say yes, or in System Settings |
| 2. The other Nonlinear takes the invitation | Its first request, with the right fingerprint | It is in a guest network, or the Mac has a new address. The invitation is made anew |
| 3. For a phone, only if the trial says that it works: trust the certificate in its settings | The phone's first request | The second switch for it in the phone's settings was missed |
| *Tunnel:* 1. Which one: Tailscale's Funnel, or one of my own. "Everybody can try this door" | The choice | |
| 2. *Funnel:* allow it for this Mac, on Tailscale's page. *My own:* lead it to the port that is shown, on `127.0.0.1` | Tailscale's program says that it may; or you say so | Funnel isn't allowed in this network yet. The button opens the page. Or this kind of Tailscale app can't do it: the page says which one can |
| 3. *Funnel:* "Turn it on", the whole command is shown. *My own:* paste its address | From outside: the carrier's door answers, with a lock, and the server's is nowhere | A new address can take 10 minutes, by Tailscale's page. It goes on looking |
| 4. Nothing: a call without a key, then a piece there and back | The 404 that everybody gets, then the piece | The tunnel leads to another port. The right one is shown |

## Global Constraints

Those of 1b and stage 2 hold, and:

- **A carrier is never trusted.** No task may give one a word, a name, or a decision, whoever runs it.
- **Two clients and no more:** `OverHttp` for every program that speaks `carry/1`, and `OverSupabase`. Whatever else differs comes from `about`, also each limit, which can be "none". Above the trait `Carrier` no code asks which one it is.
- **What isn't in the kit isn't promised.** A change to `carry/1` changes `docs/carrier.md`, the kit, both programs and the text for Supabase in one pull request. The number goes up if an old side can't go on, and a home speaks the last two.
- **`crates/server` keeps listening on `127.0.0.1` only.** The carrier in the app has a port and an address check of its own.
- **The kit** speaks to another address than `127.0.0.1` only when a person types it.
- **A rule of another company** is shown only where an account can be closed or limited for it, only when somebody picks that choice, once, in one sentence with a link. Here that is one: a tailnet on the free plan that is used for work. "Tailscale can suspend an account for this. Read it at Tailscale." The sentence is an entry of the one table `SAYS` ([More AI programs](2026-12-27-more-ai-programs.md), Task 3), with no day on the screen, and nothing here has one of its own.
- **Every length of time has an end that means "Never", "For good" or "No end".** In the code that is `None`, never 0 and never a big number. The days and months of Cloudflare and Supabase aren't meant: they are facts.
- **On a page a service has its name and says what it does there,** never "the company": "Cloudflare, which passes messages between your phone and this Mac".
- **No key of a project at Supabase that opens everything** is ever asked for. If somebody pastes one (`sb_secret_`, or the older `service_role`), it is refused before it is saved, with the name of the right one.
- **Whoever builds something that gets connected brings its walk in the same pull request,** in the form of stage 2, Task 10b: `crates/wire/walks/<name>.json`, its `WalkWork` and its `Connection`. No page here has steps of its own. "The walks" below says which task brings which.
- **What a word means** stands behind the little "i", never in the open.
- **Each task that changes the board's tables has a numbered file of its own,** and none opens one that is merged: 7 `carriers.sql`, 19 `hand_over.sql`, 21 `new_home.sql`, 22 `lent.sql`. The others here change none. (`supabase/carrier.sql` is no such file: it is a text that is pasted again as a whole.)
- **What may happen only once at a time is held by the database,** by a unique index or in one step, and not by the order of our calls. A test begins the second one in the moment in between.
- A task that makes a setting brings its row for the table of stage 13. A new package gets its license and documentation read first.

**Taking it away again** (`away` of each walk):

| Walk | What ends | What stays there, and how it goes |
|---|---|---|
| `cloudflare`, `cloudflare-terminal` | Phones and people hear nothing new. They keep what they had | The program, until a new key takes it down, or you delete it on Cloudflare's page. The account stays |
| `supabase` | The same | **The tables: Nonlinear has no key that could remove them.** The page gives a second text to paste, which takes away only what the first one made. Or you delete the whole project there |
| `phone-app` | Phones open what they have, and get no new version | The files, wherever you put them |
| `server` | The same as at Cloudflare | The program and its folder. The page shows the two lines that stop and remove it |
| `straight-tunnel` | The second port closes at once, and Funnel goes off if Nonlinear turned it on | At Tailscale: that this Mac may use Funnel. A tunnel of your own: you stop it where you started it |
| `straight-tailscale`, `straight-home` | The second port closes at once | Nothing at Tailscale but its app. Certificates that were trusted on a phone: taken out in its settings |

Before each of them the page offers to move first (Task 7), and names who still uses it.

## Review Focus

1. **A carrier that passes the kit and still loses a piece.** Pinned in Tasks 1 and 5.
2. **"Straight to this Mac" gives somebody the server's door** in place of the carrier's. Pinned in Task 6.
3. **A move is cut off in the middle, or two run at once.** Pinned in Task 7.
4. **A key for Cloudflare lands in a log, an error or a backup.** Pinned in Task 4.
5. **Two homes think that they are the home.** Pinned in Task 19.
6. **One rule on rows too many or too few at Supabase:** a door reads another one's place. Pinned in Task 4b.

## File Structure

```
docs/carrier.md                   the interface on one page (Task 1)
docs/hosting.md                   a guide for each way, and what hangs on the makers (Tasks 2, 8)
docs/addresses.txt                every address in the program: who asks, why, how to change it (Task 2)
docs/security/carriers.md         the threat model, a part for each carrier, and what the attacks found
crates/wire/src/carry.rs          the types of carry/1
crates/server/src/carry/          mod.rs (Carrier)  over_http.rs  over_supabase.rs  line.rs  used.rs (counts)  pace.rs
supabase/                         carrier.sql, what one pastes there; test/
web/src/phone/                    over_supabase.ts, beside the carrier of stage 2
crates/carrier/src/               lib.rs door.rs boxes.rs logs.rs lines.rs rooms.rs files.rs keeps.rs main.rs
crates/carry-kit/src/             main.rs, one file for each part, liar.rs (a stand-in that sits before any carrier)
crates/server/src/put_up.rs       puts the program up at Cloudflare with a key that is used once
crates/server/src/moving.rs       crates/core/src/carriers.rs
crates/wire/walks/                supabase.json phone-app.json server.json straight-{tailscale,home,tunnel}.json
crates/server/src/walks/          the same names: how each step is looked at
deploy/                           Dockerfile compose.yml nonlinear-carrier.service
```

## What can run side by side

```
before stage 2     1 the interface and the kit ─┬─ stage 2, in its new words ─┐
                   2 what hangs on the makers   └─ 3 trials                   │
in stage 2         its Task 6 ─ 4 Cloudflare without Terminal ─ its Task 10c (the first two walks)
right after it     1b logs, lines and rooms ─┬─ 4b Supabase: tables ─ 4c its lines and rooms ─ 4d the phone's app elsewhere ─┐
                                             └─ 5 a server of yours ─ 6 straight to this Mac ────────────────────────────────┴─ 7 moving ─ 8 the page ─ 9 attack, the yes
after 9f           21 new homes ─ 22 a model over the same line
a stage of its own 13 Linux (with stage 10) ┊ 14 a design first ─ 15 the owner ─ 16 the ways in ─ 17 agents ─ 18 people ─ 19 handing over ─ 20 attack, the yes
```

**Task 4 comes after stage 2's Task 6 and before its Task 10c.** It puts up what stage 2's Task 6 has built, whatever that is, and needs nothing of `carry/1`. So no other task of this plan has to be there for it. **If the work stops anywhere,** what is done is of use by itself: after stage 2 the phone works over Cloudflare, after 4c people can share over Supabase, after 6 nobody in between is needed. Each way can be taken away again by its walk, and "Only on this Mac" is always there.

---

# Part one: before stage 2

### Task 1: The way of speaking, and the kit

**Files:** Create: `docs/carrier.md`, `crates/wire/src/carry.rs`, `crates/server/src/carry/{mod,over_http,used}.rs`, `crates/carrier/` (boxes in memory), `crates/carry-kit/`. Test: `crates/carry-kit/tests/kit.rs`. **Waits for** nothing. **Has to be in before** stage 2's Tasks 6 and 8. **Interfaces, produces:**

```
GET    /v1/about                                 with any door key: About. Without one: the 404 that everybody gets
PUT    /v1/place/{place}                         home: { kind, doors, until, app_at }. Again: as it is now
DELETE /v1/place/{place}                         home: empties it, leaves one last frame if there is one
POST   /v1/exchange                              home: frames up, "taken up to"; back: mail, who is looking, strangers refused
GET    /v1/place/{place}/after/{series}/{n}      a door that may take: frames, and when the home was last here. ?looking= ?wait=
POST   /v1/place/{place}                         a door that may put: one frame
```
```rust
pub struct About { pub speaks: Vec<u32>, pub program: String, pub version: String, pub parts: Vec<CarrierPart>, pub limits: CarrierLimits, pub requests_today: BTreeMap<PlaceId, u64> }
pub enum CarrierPart { Box, App, Wait, Log, Line, Room, #[serde(other)] Unknown }          // a newer one doesn't break an older home
pub struct CarrierLimits { pub piece: Option<u64>, pub frames: Option<usize>, pub waiting: Option<u64>, pub places: Option<u64>, pub lines: Option<u64>, pub stored: Option<u64>, pub allowance: Vec<CarrierAllowance> }
pub struct CarrierAllowance { pub of: Of, pub most: u64, pub used: Option<u64>, pub ends_at: Ms }      pub enum Of { Requests, Rows, Messages, Out }   // a day at Cloudflare, a month at Supabase. `used: None`: the home counts. 9f's "Count"
pub fn step_every(looking: u32, step: u64, share: Option<f32>, limits: &CarrierLimits, now: Ms) -> Duration;                                 // pure, pace.rs: the table "A month on the free plan"
pub struct PlaceId(String);                    // 32 random bytes as letters. Says nothing, not even whose
pub enum CarrierSlot { Box, Log, Room }        pub struct DoorHash { pub hash: [u8; 32], pub may: May, pub most: Option<f32> }      pub enum May { Take, Put, Both }

pub trait Carrier: Send + Sync {               // crates/server/src/carry/mod.rs. What a home and a Nonlinear that takes part need
  fn about(&self, key: &DoorKey) -> Result<About, CarryError>;
  fn place(&self, home: &DoorKey, place: &PlaceId, as_it_is: &PlaceNow) -> Result<(), CarryError>;
  fn empty(&self, home: &DoorKey, place: &PlaceId, last: Option<&Frame>) -> Result<(), CarryError>;
  fn exchange(&self, home: &DoorKey, up: &Up) -> Result<Down, CarryError>;
  fn after(&self, key: &DoorKey, place: &PlaceId, from: Mark, how: &Asking) -> Result<Frames, CarryError>;
  fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError>;
}                                              // Task 1b adds `line`
pub enum CarryError { NotThere, NotOurs, UsedUp { until: Option<Ms> }, TooBig { most: u64 }, Full, NotACarrier(String), OtherVersion(Vec<u32>) }
```

**These calls wait for the network, so none runs on one of Tokio's workers.** Each goes through `spawn_blocking`, as the rounds of stage 2's Task 8 do, and has a time limit, 10 seconds at first as there; for a slow server of one's own it can be longer or have no end ("What can be set"). What waits longer than those 10 seconds, an `after` with `?wait=` and later the line, has one thread of its own for each carrier and never one of the shared ones, so many carriers can't use them up. `crates/carrier` is a server of its own: there a request that waits holds no thread.

**A page from another address** (a phone's app at a second place, a domain of one's own) may speak to a carrier only if the home has named that address: `app_at` of a place, none at first. `docs/carrier.md` says it in full. For the two calls that a page makes (`after`, putting one frame; both name the place) a carrier answers the browser's question beforehand (`OPTIONS`) with exactly that address, `GET` and `POST`, and the headers `Authorization`, which holds the door key, and `Content-Type`; no cookies, never `*`. `about` and the home's calls are never opened to a page: what it has to know of its carrier's limits, the home tells it, sealed. From any other address, and for a place that isn't there, the answer is the 404 that everybody gets. An open line has no such question, so there the carrier compares `Origin` itself; a Nonlinear sends none. At Supabase its own interface answers, and the door key is inside the call.

`Frame` is stage 2's (its Task 5). **Of the open head a carrier reads version, place, direction, series, number, piece and `fresh`,** and hands on the rest, so 9f can add its sender. **A log goes to everybody with a door, and its frames say so:** `Way` gets a third word, `ToAll` (Step 5). A box refuses `ToAll`, and a log refuses the other two. In the kit a frame has random bytes in place of sealed text, because a carrier can't tell. `most` is how many messages a second a line may send (9f gives the numbers). `carry-kit <address>` runs everything that `about` names, over the address alone, so a carrier can be written in any language. Each test goes through the trait, so the same ones run over `OverSupabase`.

- [ ] **Step 1: Write `docs/carrier.md`,** one page, from which alone somebody can build a carrier: the addresses, the head, the parts, what a carrier must do and never do.
- [ ] **Step 2: Write the kit,** for `box`, `app` and `wait` in full. `log`, `line` and `room` come with Task 1b:

```rust
without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same()   // byte for byte, also for a place that isn't there
a_door_that_may_take_cant_put_and_the_other_way_round()
only_the_home_opens_closes_and_exchanges()
what_was_taken_in_is_there_after_a_hard_stop()          // the kit is told how to stop and start the carrier; without that it says "not looked at"
two_puts_of_the_same_number_leave_one()                 fifty_puts_and_exchanges_at_once_lose_none()
fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there()
a_closed_place_gives_only_its_last_frame()              an_unpaired_place_goes_by_itself()
the_doors_as_they_are_now_shut_out_whoever_isnt_among_them()                // from the next call on. Open lines: Task 1b
it_keeps_to_the_limits_that_it_names()                  // one byte more than `piece` is TooBig, and says the number
a_day_that_is_used_up_is_said_with_its_end()            a_request_that_waits_ends_with_the_first_frame()
the_app_comes_byte_for_byte_with_the_right_headers()    // those of stage 2, Task 6
nothing_it_answers_says_what_kind_of_piece_it_was()
a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404()   // in a real browser: the question beforehand, each call, a wrong key
a_box_takes_no_frame_to_all_and_a_log_no_other()        // the second half with Task 1b
```
And in `crates/server`, not in the kit:
```rust
fifty_carriers_that_never_answer_hold_up_nobody()       // the window's calls and the phone's rounds go on as fast as before
```
- [ ] **Step 3: The liar.** `Liar`, around anything that is a `Carrier`, so around Supabase too; and `carry-kit liar <address>`, which stands before a program and so also lies to the page. It repeats, drops, swaps, delays, mixes places and gives back yesterday's state. Stage 2's Tasks 8 and 13 use it in place of a stand-in of their own.
- [ ] **Step 4: Implement** `OverHttp` and the Rust carrier with boxes in memory, until the kit passes. It is stage 2's stand-in and becomes the real one in Task 5. **Show that the kit bites:** ten breaks, each seen by its own test. Run: `cargo test -p nonlinear-carry-kit`. Expected: all pass.
- [ ] **Step 5: What stage 2 does from the first day, so that nobody pairs twice.** In its table "The keys", each phone and the Mac get **a second key pair, only for signing** (ECDSA with P-256), because one made for opening can't sign (9f). In its Task 5 `Pair` gets `my_sign` and `their_sign`, and the hello carries both public halves; and `Way` is `ToPhone`, `ToMac` or `ToAll`, with `ToAll` in `sealed.json` and refused by `Order` for a box. Nothing has been sealed with this head yet, so there is no older form to go on with. If stage 2's Task 5 is merged before this, `v` goes up, and a home reads the last two. In its Task 6 the program at Cloudflare keeps `app_at` for each box and answers a page from there. In its Task 7 `devices` gets `sign_key`. In its Task 8 the picture holds the Mac's signing half, too. In its Task 3 the row on keys that last for weeks counts for both.
- [ ] **Step 6:** An agent that has seen only `docs/carrier.md` writes a tiny carrier in another language. Where it has to ask, the page is mended. **Commit:** `git commit -m "wire, server: one way of speaking for everything that carries sealed pieces"`

### Task 1b: Logs, open lines and rooms

**Before 9f's Task 6b,** and before live pages for one person with two devices. **Files:** Modify: `online/src/`, `crates/carrier/src/{logs,lines,rooms}.rs`, `crates/carry-kit/`, `docs/carrier.md`. Test: the kit. **Interfaces, produces:** `Carrier::line`, and `GET /v1/line`: one WebSocket, with places and door keys in its first message, never in an address.

- [ ] **Step 1: Read 9f as it is by then,** and correct the interface where it needs more. In the same pull request two names of `crates/wire/src/carry.rs` that other things have too become `CarrierSlot` (it was `PlaceKind`) and `CarrierAllowance` (`Allowance` is what is left of an AI plan). The table "What this plan needs from a carrier" there is the measure.
- [ ] **Step 2: Write the failing tests** into the kit: a frame is written once, whether 2, 5, 25 or 100 read it, and a reader costs no row; who was away gets exactly what they missed; who came later gets from where their door begins; a door that is taken away ends that line within a second; one line hears of all places of a device, takes its mail and says what is looked at; it sleeps and wakes without losing anything; a room keeps nothing, and passes each message on once, in one order with a number, to those on the home's list; each line hears only its own pace, in steps, and never how many are sending or where; the carrier keeps one most for all live rooms of a home together and one for each person, counted over all their lines and after each new start of one, and the home says which doors belong to one person; a line that goes past its pace is closed and may come back after a wait that doubles; 100 in a room where 5 write; one slow reader holds up nobody; a line that breaks 20 times. What a carrier can't do it says in `about` (`numbered`, `measured`), and the test then looks for the way around it.
- [ ] **Step 3: Run, implement in both programs, run.** At Cloudflare all of it is one object, by 9f's reckoning, and lines sleep in between. **Commit:** `git commit -m "online, carrier: logs, open lines and rooms"`

### Task 2: What hangs on the makers

**Files:** Create: `docs/addresses.txt`, `scripts/check-addresses.sh`, `docs/hosting.md` (its first part). Modify: `.github/workflows/ci.yml`, `AGENTS.md`, `scripts/test-guards.sh`. Test: `crates/proof/tests/calls_nobody.rs`

- [ ] **Step 1: Write the failing tests:** the script looks into the *finished* app, `non`, the page and the carrier for every web address, and stops at one that isn't in the list; each line says who asks, when, what goes along and how to change it, or "only text, never called"; a made-up address in each of the four is found. **The program itself:** started new, with a moved clock and a proxy that writes down each call, it calls nobody. With one thing turned on, only that thing's address.
- [ ] **Step 2: Implement.** "What hangs on the makers", the table above, stands in Preferences on the page "New versions" (stage 13, Task 5), and in `docs/hosting.md`. `AGENTS.md`: nothing may count on a service that only the makers have, and a new address needs its line. **Commit:** `git commit -m "docs, scripts: name every address in the program and what hangs on the makers"`

### Task 3: Trials

**Files:** Create: `docs/notes/carriers-trial.md`. Trial code stays in the scratch folder. The rows without "(owner)" need no account.

| Question | What the pages say | If it doesn't work |
|---|---|---|
| Does stage 2's program pass the kit on `workerd`, also with sleeping lines? | One instance keeps objects on local disk, experimental. *Nothing on sleeping lines* | The guide says so. We ship ours anyway |
| **(owner)** Does an iPhone take the app from `tailscale serve`: Home Screen, camera, storage, a notice? | It has a real certificate. *Nothing on Home Screen apps* | "Straight to this Mac" is for Nonlinears only, and a phone needs one of the other ways |
| **(owner)** Does it take a certificate made at home, once that is trusted in its settings? | *Not found* | Tailscale only |
| **(owner)** Does Tailscale's Funnel run from the usual Tailscale app on a Mac? | All plans have it; ports 443, 8443 and 10000. *By a summary a Mac needs the open source kind of its app* | The walk says which app it takes, and a tunnel of one's own stays |
| Does the Mac ask before Nonlinear may reach, or be reached by, a computer at home? | *Not found* | One sentence before it asks |
| Supabase, with an empty project and made-up words **(owner)**, or its own program in CI: does a live channel open with the public key alone, by a rule on its name? | Rules, the topic and headers are described. *That it works without a sign-in: not on that page* | No live line there at first: everybody asks. Beside it the choice "public access on", with what can happen |
| May functions there belong to a role of ours, for which the rules on rows hold? | Roles can be made. *Not said for functions* | The check of the door inside each function, once more as a test |
| How does Supabase count toward its 100 messages a second: sent, or also delivered? Do our locked bytes go through as they are? | A month counts both. Bytes go since version 2.91 of its program, and ours speaks the same form | Slower, and the table is corrected |
| May the phone's app lie at a second place, with a list of allowed addresses in the page itself? | *Not tried* | Cloudflare only, which can send that list along |

- [ ] **Step 1: On this Mac,** the rows that need nobody. **Step 2 (owner): Yes or no** to those with an iPhone or an account, with made-up words and an empty place. **Step 3: Write down** what happened. **Commit:** `git commit -m "docs: record what the trials of the carriers showed"`

---

# Part two: right after stage 2

### Task 4: Cloudflare without Terminal

**After stage 2's Task 6 and before its Task 10c,** which makes the walk from it. It puts up what stage 2's Task 6 has built, whatever that is, and needs nothing of `carry/1`. **Files:** Create: `crates/server/src/put_up.rs`, `docs/notes/put-up-trial.md`. Test: `crates/server/tests/put_up.rs` against a stand-in for Cloudflare's calls. **Interfaces, produces:** `OnceKey`, a type that can't be printed or saved, typed into the Mac's own window for a secret (`Desk::ask_secret`); `put_up::{accounts(&OnceKey) -> Vec<Account>, there_already(&OnceKey, &Account) -> Vec<String>, up(&OnceKey, &Account, What) -> Result<Address, PutUpError>, down(..)}`, `enum What { Carrier, FilesOnly }`; `PutUpError`, one for each answer that the walk has words for.

- [ ] **Step 1 (owner): The trial,** once, with an empty account and an empty program:

| Question | What the pages say | If not |
|---|---|---|
| Which right does the list of accounts need? | The form knows `account_settings`, to read. *Not said for the list* | That second right in the form; else the owner pastes the number of the account |
| Can the program be put up by calls alone, with its SQLite object and without logs? | Files, program and keys are described. *Those two not on that page* | Without Terminal it is `FilesOnly`, and the walk goes on in Terminal |
| Can the account's first address be made with the same right? | *By a summary: yes* | One press at Cloudflare, with the button to it |
| Can a key delete itself? | *Not said* | You delete it, as the walk has it |

- [ ] **Step 2: Write the failing tests:** a marker word as key is in no log, error, event, answer, file, backup or crash; it is gone after the last call, also when one fails; each call can fail and the next try goes on; other programs in that account are named first and never touched; what is put up is byte for byte what `npm run deploy` puts up, with logs and preview addresses off; a new version goes the same way and asks for a new key; `FilesOnly` puts up no program and no secret; `down` takes away only ours, after a yes.
- [ ] **Step 3: Run, implement, run.** **Commit:** `git commit -m "server: put up the online copy with a key that is used once"`

### Task 4b: Supabase: the tables and their doors

**Waits for** Task 1 and its two trials. **Files:** Create: `supabase/carrier.sql`, `crates/server/src/carry/over_supabase.rs`, `web/src/phone/over_supabase.ts`. Modify: `ci.yml` (a job on Linux with a real Postgres, and one with Supabase's own program for one's computer; its license is read first), `crates/carry-kit/`. Test: the kit, `supabase/test/doors.sql`, `crates/server/tests/over_supabase.rs`. **Interfaces, produces:** the seven functions and seven tables of "Supabase, in full"; `OverSupabase { project: Url, public_key: PublicKeyOfProject }`, which is a `Carrier`; `fn text_to_paste(home: &DoorHash, plan: Plan) -> String`, pure: it holds a hash and no key.

- [ ] **Step 1: Write the failing tests,** first for the doors, each as somebody who has only the public key, and straight at the tables too, not only through the functions:
```sql
nobody_reads_or_writes_a_table_directly                -- every table, every kind of call, as `anon` and `authenticated`
a_door_sees_its_own_place_and_no_other                 -- 3 homes' worth of made-up places, each door against each row: the table above, cell by cell
a_door_that_may_put_can_fill_a_gap                    -- not again, not below what was taken, not the other direction, not above the size, not into a closed place
a_door_that_was_taken_away_is_shut_at_the_next_call
a_wrong_door_and_a_place_that_isnt_there_answer_the_same
a_function_does_nothing_with_a_strange_search_path     -- names in the script are whole
the_text_pasted_twice_changes_nothing_and_a_newer_one_keeps_every_frame
the_text_for_taking_it_away_takes_only_what_is_ours    -- and leaves a project as it was before
it_touches_nothing_else_in_that_project                -- a project with tables of its own, compared before and after
```
Then in Rust and on the page: the whole kit for `box` and `log`; two exchanges at once are one after the other; a key that opens everything is refused before it is saved or sent; a paused project, an answer 402 (above the month) and a database that takes nothing any more each have their sentence; what was taken away makes room again within a day (Postgres clears up by itself, set to do it early for `frames`); what waits there stays below three fifths of what `about` names (300 MB on the free plan); the home gives a sign of life a few times each day, also on a day without changes.
- [ ] **Step 2: Run, implement, run.** Bytes go through this way as base64, a third more. **Commit:** `git commit -m "supabase, server: carry sealed pieces over a project of one's own"`

### Task 4c: Supabase: open lines, live rooms, and the month

**Waits for** Tasks 1b and 4b. **Files:** Create: `crates/server/src/carry/{line,pace}.rs`. Modify: both `over_supabase`, `supabase/carrier.sql` (the rule on `realtime.messages`), `Connection` and what hangs on it ("The walks"). Test: the kit, `crates/server/tests/month.rs`. Messages are made up here; 9g brings the real ones.

- [ ] **Step 1: Write the failing tests:** a channel whose name doesn't stand in the table can't be joined; nobody can list names; somebody is taken out: the others are on the new channel within 5 seconds, and what goes there never reaches the old one, also if that one's line stays open; **from the moment that the home takes somebody out** it sends nothing into the old channel, 5 devices that write at that moment stop there before any of them sends on the new one, and one that doesn't answer keeps the page at "Being taken out"; a line that goes on sending into the old channel until all lines break: the page names it, everybody asks meanwhile, and after "Close all lines" it can't join any more; without private channels nobody joins one before the owner has chosen it; nothing of a room or a log's live step is kept in any table; `nl_first` gives each number once, 50 at the same moment, and the same one to the same id, also when the first answer was lost; numbers 2 and 3 come before 1, or 1 never comes: all see the same in the end, and nobody waits; two who ask for the same thing get an order that all see the same; a line ends after a day in the middle of writing, and no letter is missing; more than 200 devices: the next one asks and says "a little later"; `the_month_of_the_table`, simulated for 2, 5, 25 and 100 people: messages, bytes and connections beside the table; at half of the month the pace doubles, and the page says so once; the home's own count and what a stand-in counted differ by less than 10%; 25 who write at once hear that this isn't live here; the brakes hold: never above four fifths of the messages a second that `about` names, none on a server of one's own.
- [ ] **Step 2: Run, implement, run.** Brings the walk `supabase`. **Commit:** `git commit -m "supabase, server: open lines and live rooms within a free month"`

### Task 4d: The phone's app at a second place

**Waits for** Tasks 4 and 4b, and the trial in Task 3. **Files:** Create: `crates/server/src/app_files.rs`. Modify: `web/phone.html`, `crates/server/src/phone/watch.rs`. Test: `crates/server/tests/app_files.rs`. **Interfaces, produces:** `app_files::folder(for_carrier: &Address) -> PathBuf`: the phone's files, with the list of allowed addresses inside the page, for places that can't send one along. Where the app lies stands in the Keychain, in one item with the door key and the fingerprint of its files, because every program of the owner's can write into the database: a false address there would let the Mac look at good files while the phone gets others. Task 7's table only shows it.

- [ ] **Step 1: Write the failing tests:** the page may speak to this one carrier and to nothing else, and no header that `FilesOnly` brings along forbids that (a browser goes by both lists); an address for the app that somebody wrote into the database is never looked at; each hour the files there are compared as at Cloudflare, and a changed one stops the sending and the taking; the carrier changes and the app's address stays: a phone needs no new scan, only the new files; a place that adds or changes a letter is named with the file; it isn't there: phones keep what they have, and the page says which of the two places is missing.
- [ ] **Step 2: Run, implement, run.** Brings the walk `phone-app`. **Commit:** `git commit -m "server, web: let the phone's app lie at a second place"`

### Task 5: A server of yours

**Files:** Modify: `crates/carrier/src/`. Create: `deploy/{Dockerfile,compose.yml,nonlinear-carrier.service}`. Modify: `ci.yml` (built and tested on Linux, both kinds of chip). Test: the kit, `crates/carrier/tests/on_its_own.rs`. **Interfaces, produces:** the program `nonlinear-carrier` with three settings: `CARRIER_FOLDER`, `CARRIER_PORT`, `CARRIER_HOMES` (a file with the fingerprints of the homes that may use it, one line each).

**Several homes may share one.** Each has only its own places, and whoever runs it learns no more than Cloudflare would.

- [ ] **Step 1: Write the failing tests:** the whole kit, on disk; killed 500 times in the middle of puts and exchanges, nothing that was answered is lost; the disk is full: refused in words, and it goes on when there is room; the clock jumps by a year; two homes on one carrier can't see, count or fill each other's places; the measure for each home is a setting, "none" at first; 10,000 wrong keys from one address don't slow the others down, and leave no row; it takes the caller's address only from the program in front; it calls nobody; an update keeps all places; it runs without rights, and only its folder can be written; its log has no place, address or size of a piece.
- [ ] **Step 2: Run, implement, run.** SQLite as in the core: WAL, `synchronous=FULL`, one writer.
- [ ] **Step 3: Three ways to start it,** each tried on a fresh Linux: the container with Caddy beside it (`compose.yml`, where one types only the domain and the fingerprint; without a domain only Nonlinears can use it), one file with systemd (also on a NAS with an ARM chip), and behind Tailscale. Caddy's license and documentation are read first. Brings the walk `server`. **Commit:** `git commit -m "carrier: run on a server of one's own"`

### Task 6: Straight to this Mac

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 27, Step 5, offers this way first in the phone's walk.*

**Files:** Create: `crates/app/src/straight.rs`. Modify: `crates/carrier/src/lib.rs`, `crates/server/src/carry/mod.rs`, `quit.rs`, `outside.rs`. Test: `crates/app/src/straight_tests.rs`, `crates/server/tests/straight.rs`. **Interfaces, produces:** `Straight { through: Through, port: u16 }`, `enum Through { Tailscale, MyNetwork { cert: Fingerprint }, Tunnel }`.

The carrier of Task 5 runs inside the app, on a port of its own. Its file is in no backup: bundles are made anew, and mail stays with its sender until the home has it (stage 2).

- [ ] **Step 1: Write the failing tests:** off, nothing listens; on, there is a second port, and no call of the server can be reached there: each is tried with every key there is, the window's too; with Tailscale and a tunnel it listens on `127.0.0.1` alone, with "my own network" only on the address that was picked; the certificate's fingerprint is in the invitation, and a false one is refused before a word is said; the network changes or the Mac sleeps: it says "Not reachable right now" and comes back; `tailscale` isn't there, isn't signed in, or has no certificates turned on: each has its sentence; a tunnel of one's own: Nonlinear starts nothing and shows the port, and what comes through it reaches the carrier's door only; Nonlinear runs `tailscale serve` or `tailscale funnel` only after a press that shows the whole command, and takes back only what it set itself; the one sentence about Tailscale comes when somebody picks it, and not before or again.
- [ ] **Step 2: Run, implement, run.** With "my own network" a phone works only if Task 3 says so. Brings the walks `straight-tailscale`, `straight-home` and `straight-tunnel`. **Commit:** `git commit -m "app: let phones and people reach this Mac without anybody in between"`

### Task 7: Several carriers, and moving

**Files:** Create: `crates/core/src/carriers.rs`, `carriers.sql`, `crates/server/src/moving.rs`. Modify: `post.rs`, `crates/server/src/homes/ask.rs` (9f), `web/src/phone/`. Test: `crates/server/tests/moving.rs`. **Interfaces, produces:** tables `carriers(id, name, address UNIQUE, app_address, is_main, made_at, ended_at)`, with a unique index over `is_main` where it is 1, `moves(id, from_carrier, to_carrier, began_at, turned_at, ended_at)`, with one that allows a single row without `ended_at`, `moved(move_id, place, went_at, PRIMARY KEY(move_id, place))`; `projects.carrier_id`; a kind of sealed message, `Moved { what: MovedWhat, kind, address, place, door, cert }`, `enum MovedWhat { Carrier, Home { open_key, sign_key }, OneProject { .. } }` (the last two for Tasks 19 and 21); `WindowOp::{Carriers, AddCarrier, TryCarrier, MoveTo { carrier }, EndMove}`. Door keys stay in the Keychain, each with the address that it is for and that of the app: only those are ever called, and the table's are only shown. **One main carrier, and one move at a time.** The old main one ends and the new one begins in one step. Whoever wants a second move is told of the first, and may end it or turn it round; to turn round is the same row, not a new one.

- [ ] **Step 1: Write the failing tests:**
```rust
nothing_moves_before_the_new_one_was_tried()             // about, a place, a piece there and back, the app's files
both_work_until_everybody_is_there()                     // 25 homes that take part, each asleep at another time
what_was_put_into_the_old_one_after_the_move_still_arrives_once()
a_move_cut_off_anywhere_goes_on()                        // 200 hard stops, on either side
two_moves_begun_at_once_are_one()                        // two windows, and a hard stop between looking and writing. The second hears of the first
there_is_always_one_main_one()                           // two who choose at the same moment, 200 hard stops: never two, never none
a_move_can_be_turned_round()                             // and those who had gone come back without pairing
a_moved_message_counts_once_and_only_from_the_home()     // repeated, old, and by the liar
a_private_address_waits_for_a_press_on_the_other_side()  // and an address of clouds' sign-ins is never called
a_phone_says_scan_once_and_sends_what_waits_first()      // its old copy can be read until then. With its app at a second place that stays, it follows by itself
from_cloudflare_to_supabase_and_back()                   // other limits: pieces are cut anew, and nobody notices but for the pace
the_old_one_is_emptied_only_after_a_yes_that_names_who_hasnt_moved()   // canceled phones that haven't cleared themselves, too: whoever gets the old address next could read them
the_old_one_is_gone_already()                            // nobody can be told: the page says so, and makes invitations anew for all with one press
a_project_with_a_carrier_of_its_own_stays_when_the_main_one_moves()
two_homes_with_different_carriers_share_both_ways()      // ten things, broken off at random
```
- [ ] **Step 2: Run, implement, run.** Expected: 15 passed. **Commit:** `git commit -m "core, server: move to another carrier without losing anybody"`

### Task 8: The page, the setup and the guides

**Files:** Create: `web/src/screens/preferences/how-it-gets-there/`. Modify: `web/src/screens/{project,preferences}/`, the setup of stage 13, `docs/hosting.md`. Test: `web/tests/how-it-gets-there.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes.
- [ ] **Step 2: Write the failing tests:** the five lines of each way are in sight without a press; a way that hasn't had its yes says "Not yet"; "Another one" takes an address, asks it what it can do, and says in words what won't work over it; how much of the day or the month is used, for Supabase as "about", or "This one has no limit"; from half of it on it sends more slowly, and from 70 percent on the Mac and the phone say so and only questions that wait still go at once; each way opens its walk and has no steps here; who has moved and who hasn't; "Try it" sends a piece there and back; a model that is lent and each way with who can read what stand on "Who can see what" (9f); keyboard, VoiceOver, 960 by 640, light and dark.
- [ ] **Step 3: The setup** has one question for this and not two: "What do you want to do with it?" (stage 13, Task 12). Whoever ticks the phone or people gets the ways, in the decided order, each with its walk. For a phone Cloudflare stands first, because Supabase needs a second place for its app.
- [ ] **Step 4: `docs/hosting.md`,** one part for each way: what it costs, who sees what, how to end it, and the steps, made from the walk's own file. Somebody who isn't a programmer tries the first one from the page alone. Then the carriers that others wrote: by whom, with which parts, and whether we have read them. **Commit:** `git commit -m "web, docs: choose how it gets to your phone and to other people"`

### Task 9: Prove it, attack it, and the yes *(for each way by itself)*

**Files:** Create: `docs/notes/carriers-results.md`. Modify: `docs/security/carriers.md`

- [ ] **Step 1: Before Tasks 4 to 7 are built,** 4b and 4c among them: the table "The attacks first" in full in `docs/security/carriers.md`, a part for each way, a test for each line. An agent of another model family names what is missing.
- [ ] **Step 2: Prove:** the points of "It works when", as far as they are built, 20 times each. With 2, 5 and 25 people, and stage 2's long day over each carrier.
- [ ] **Step 3: A fresh agent for each way,** then one of another family. *Server:* fill it, stop it, read another home's places, get out of the container. *Straight:* reach the server's door, act as the window, get in from a web page. *Supabase:* with only the public key, then with one door, read or fill another place, learn a channel's name, go on hearing after being taken out, use up the month; and as the owner of the project, learn more than the design admits. *Without Terminal:* get the key. *The kit:* write a carrier that passes and still cheats, and say what it gained. Only against copies on this Mac. Each finding: a failing test, the repair, the same attack again.
- [ ] **Step 4 (owner): Say yes to one page for each way.** Then a test copy first, and one full day. **Commit:** `git commit -m "docs: record what the attack on the carriers found"`

---

# Part three: the home on a server. A stage of its own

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

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 27, Step 5, lets the phone's page open in a browser of another computer that was paired like a phone, with a phone's rights, if the owner turns that on. It is not the page for browsers that this task refuses.*

**Files:** Modify: `crates/app/src/other_board.rs`, `crates/wire/walks/another-mac.json`, `web/person.html` (stage 13, Task 12c, and 9f), `crates/server/src/carry/mod.rs`. **Waits for:** stage 13's Task 12c, which is the one way that the app opens another home, be it a second Mac or a server, and Task 1b here.

- [ ] **My pick: the Mac's app is the window of another home,** by that same way, and this task gives it the open line (`Carrier::line`) of that home's own carrier. No second window for it, no new door, the same sealing, and people and phones come the same way. It asks for much more than a phone, so its calls are measured first. **Until then** the guide names a tunnel by `ssh`, for the owner alone: nothing to build, but it needs Terminal. **Not:** a page for browsers, which would put the owner's rights on the internet.
- [ ] **Tests:** every call of the window gives the same here and there; what only a Mac can do happens on the Mac of whoever pressed; the window says which home it shows; the line breaks and nothing is lost.

### Task 17: Agents and their folders

Agents run on the computer of whoever owns them. Their way in is stage 10's: `non` with a ticket. **New is a helper on the Mac:** the app starts programs, watches folders and runs `git` and `gh` there, and reports to the home. My pick: first without it, with hooks as in the cloud, then the helper as a task of its own. **Tests:** those of stage 10, with ten agents of three people on three computers. Above all, 1,000 times: one issue, one claim.

### Task 18: People

As 9f has it, with one more line before they join: "This board is on a server that <name> looks after. They can read all of it."

### Task 19: Handing the home over

**Files:** Create: `hand_over.sql`. **Interfaces, produces:** `HandOver { from, to, home_number }`; table `hand_overs(home_number PRIMARY KEY, to_key, began_at, done_at, broken_off_at)`, with an index that allows a single open row. The home's number goes up with each handing over, stands in the database, in the keys and in each sealed message, and a lower one is refused.

**A number belongs to one new home and is used once.** The old home takes the next number and writes the new one's key beside it in one step, before it sends a word. While that row is open there is no second handing over. If it is broken off, its number is gone, too, and the next try takes a higher one. The message "this is the home now" names number and key and is signed by the old home, once and as the last step. It can be broken off only before that. Whoever takes part holds on to the first key that they saw for a number, and says so if another comes with the same.

- [ ] **Tests:** two handings over to two computers, begun at the same moment and with a hard stop between looking and writing: one goes on, the other is refused with the first one's name, and no number is ever given twice; one is broken off and its new home wakes up later: nobody follows it; cut off at every step, there is exactly one home, or none, which is said and mended with a press; the old one opens to be read only, and "Bring it back" makes it the home again after the new one has stopped; an old backup that is started somewhere doesn't get a single message, because its number is lower; agents, phones and people go on without pairing, since address and keys come along; a claim that was live stays live; keys travel only sealed from one home to the other.

### Task 20: The attack, and the yes

- [ ] As Task 9, with Task 14's table. **(owner)** The yes, first with a test copy for a week. **Commit** in each task, last: `git commit -m "docs: record what a home on a server showed"`

---

# Part four: other homes, over the same line. After 9f

### Task 21: When a project gets another home, or its home is gone

For a project use the offer in 9f/13d. Check both presses and the current deadline at the move. A cancellation from either side or expiry before acceptance leaves the original where it was.

**The pages and rules are 9f's** (its Tasks 10e and 13d). Here is the road under them. **Files:** Create: `new_home.sql`. Modify: `crates/server/src/moving.rs`, `crates/server/src/homes/ask.rs`. Test: `crates/server/tests/new_home.rs`. **Interfaces, produces:** `MovedWhat::OneProject { new_home, open_key, sign_key, agreed: Signature }`, signed by the old home **and** by the new one; `GoneHome { home: i64, silent_since: Ms }`; table `new_homes(id, project_id, to_key, began_at, done_at, broken_off_at)`, with an index that allows one open row for each project, so a project is never on its way to two homes.

**For good.** The new home makes a log and doors for everybody who had a share, at *its* carrier, and hands the message to the old one, which passes it on over the old log. So nobody pairs again. But the new home is another person, who can read what they write from then on: each one sees "This project lives with Person B now" and joins with one press. **A home that never comes back** can sign nothing, and its carrier may be gone, too. Then only what is here counts: whoever was allowed to keep a copy may make it their own, and one of them invites the others anew. Nobody becomes the home of the others by themselves.

- [ ] **Step 1: Write the failing tests:** a message that only one of the two signed does nothing; two new homes for one project at the same moment: one, and the other is told; from Cloudflare to a home at Supabase; cut off at 50 moments, there is one home, never two and never none; whoever was asleep for a month finds the message, as long as the old carrier is there, and else "This home hasn't answered since", after 30 days, a number of one's own, or never; whoever doesn't join keeps the state of that day as "ended", and sends nothing to the new home; claims end with a handoff before it goes; two who each made it theirs have two projects, and each says so; the old home comes back after that: it changes nothing here; a false "gone" by the carrier, which only holds back, offers nothing without the home's tick from before.
- [ ] **Step 2: Run, implement, run.** Attacked with 9f's Task 13d. **Commit:** `git commit -m "server: carry a project to another home"`

### Task 22: A model of mine for somebody else, over the same line

**Waits for** stage 12's own models, and Task 1b. Today such a model can be reached from another computer only by an open port. **Files:** Create: `crates/server/src/lent.rs`, `crates/core/src/lent.rs`, `lent.sql`. Modify: stage 12's list of models. Test: `crates/server/tests/lent.rs`. **Interfaces, produces:** table `lent(id, person_id, model, a_day, until, made_at, ended_at)`, where `a_day` and `until` can be none; `LentOp::{Models, Ask, Stop}` as mail, the answer as sealed messages on the line, only for the one who asked. To stage 12 it is one more engine on another computer, "On Person A's computer".

- [ ] **Step 1: Write the failing tests:** nothing is lent before a press for one person and one model; only words go there and come back: no tool, no file, no folder of the lender; the answer comes piece by piece, two bundles a second at first, and none is missing after a break; "Stop" ends it at the lender within a second; it stands in the lender's line for that computer (stage 12), behind the lender's own chats, any number of people; the day's measure: a number or none; the lender sees who uses it and how much, and by a choice of the borrower's never the words in a log; the lender's Mac sleeps: "Person A's computer isn't there right now"; the borrower's page always says "Person A's computer reads what you write", the lender's "It uses this Mac's memory"; a long talk of 200 KB goes in pieces; what it takes of a day or a month stands beside it, and at Supabase the page says that "Straight to this Mac" is better for this; no model of a company's account can be lent this way.
- [ ] **Step 2: Run, implement, run. Then an attack and a yes of its own.** **Commit:** `git commit -m "core, server: lend a model to somebody over the sealed line"`

## The screens that have to be drawn

"How it gets to your phone and to other people" in all its states: nothing chosen, one that is well, one not reachable, paused, the day or month nearly used, "Another one". Moving, before and in the middle, and on the phone. A project with a way of its own. "What hangs on the makers". `WalkFailed` for each walk here, with its most likely step. "This project lives with Person B now". A lent model, on both sides. Later the home on a server.

**For later:** a carrier for Firebase; a home on Windows; a native app for the phone, which could keep its key through a move.

## Read for this plan, on 2026-12-27, and what was doubted once more on 2026-12-28 (UTC)

Pages were read through a tool that sums up, so **read again what a task rests on before it begins.** The code was read directly.

- **`workerd`:** `README.md` and `src/workerd/server/workerd.capnp` in `github.com/cloudflare/workerd`; `workerd.dev/docs/` with `limitations/`, `cloudflare-compat/`, `security/`, `services/durable-objects/`; `developers.cloudflare.com/changelog/post/2026-12-03-workerd-self-hosted-durable-objects/`.
- **Cloudflare,** `developers.cloudflare.com`: `/durable-objects/platform/pricing/`, `…/limits/`, `/durable-objects/best-practices/websockets/`; `/workers/static-assets/direct-upload/`, `/workers/configuration/multipart-upload-metadata/`, `/workers/platform/deploy-buttons/`; `/fundamentals/api/reference/permissions/`, `/fundamentals/api/how-to/account-owned-token-template/`.
- **Supabase:** `supabase.com/pricing`; `supabase.com/docs/guides/` with `realtime/authorization` (rules are asked when joining), `realtime/broadcast`, `realtime/protocol`, `realtime/settings`, `realtime/limits`, `platform/manage-your-usage/realtime-messages` ("one message sent plus one message per subscribed client"), `…/egress`, `platform/free-project-pausing`, `platform/database-size`, `platform/personal-access-tokens`, `api/securing-your-api`, `getting-started/api-keys`, `auth/auth-anonymous`, `auth/signing-keys`, `database/connecting-to-postgres`, `self-hosting`; `supabase.com/changelog/29633…` (pages only with a domain); `postgrest.org/en/v12/references/api/cors.html` (which headers a page may send); `github.com/supabase/supabase-js`.
- **Other services:** `deno.com/blog/cloudflare` (9 October 2026: "will continue operating for six months"), `deno.com/deploy` ("will be sunset in April 2027"), `deno.com/deploy/pricing`; `firebase.google.com/docs/firestore/quotas`; `render.com/docs/free`.
- **The way in:** `tailscale.com/pricing` and `/terms`, `/kb/1312/serve`, `/kb/1223/funnel`, `/kb/1153/enabling-https`; `caddyserver.com/docs/automatic-https`; `developer.mozilla.org` on secure addresses.
- **Not found or not read:** the limits of Val Town, PartyKit and ntfy.sh; Caddy's license; Apple's page on notices, whose text our tool didn't get.
