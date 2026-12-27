# Where it runs. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everybody hosts for themselves, any number of people take part, and nothing runs through an account, a server or a key of the people who make Nonlinear.

**Architecture:** What lies between a Nonlinear and its phones and people is a *carrier*: a program at some address that keeps sealed pieces and passes them on, and can read none. All are spoken to in one way, `carry/1`, over ordinary web addresses. We ship two: the program at Cloudflare from stage 2, and a small one in Rust that runs on a server of one's own and also inside the app. A set of tests, the kit, decides what is a carrier. The board stays one SQLite database with one writer, on this Mac or later on a server.

**Tech Stack:** That of stage 2, and axum, tokio and rusqlite as here already. Later `object_store` for backups and a Postgres client for the copy.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.2, 2.4, 2.8 to 2.10 and 2.13, and what the owner asked for on 2026-12-27. Its first task goes before [stage 2](2026-12-26-stage-2-the-phone.md) and changes that plan. [9f](2026-12-26-stage-9f-people-and-security.md), [10](2026-12-26-stage-10-cloud-agents.md) and stage 13 use it.

**In plain words, for the owner:** nobody who uses Nonlinear needs you, your Cloudflare account or a server of yours. Each person picks where their own things pass through: their own free Cloudflare account, a small program on a computer of theirs, or straight to their Mac. Whoever only takes part just needs an invitation. All of these ways carry only locked pieces. Later the whole Nonlinear can also live on a server that is always awake.

# To read out

| Question | Answer |
|---|---|
| **Who hosts what?** | Your board: your Mac. What goes to your phone and to other people: a carrier that you picked, in *your* account or on *your* computer. Their boards: theirs. Agents: on the computer and the plan of whoever owns them. Notices on an iPhone: Apple |
| **What does it cost?** | Cloudflare: nothing on its free plan, and no card. By 9f's reckoning about 500 people who mostly read fit into a free day. A server: what the computer costs, and nothing if you have one. Straight to this Mac: nothing. Nonlinear itself: nothing |
| **What does somebody need who only takes part?** | An invitation, and a Nonlinear or a browser. No account anywhere. One exception: if you chose "Straight to this Mac" through Tailscale, they have to be let into that network |
| **Which three ways come first?** | **1.** Your Cloudflare account, with stage 2. **2.** A server of yours. **3.** Straight to this Mac. The last two are the same small program of ours, right after stage 2 |
| **How big is the server without a window?** | Getting the core onto Linux is small: nine places in the code, and a check on Linux with every change. What is around it is big: who the owner is without a window, how windows get in, and that agents and folders are on another computer than the board. A stage of its own, about as much as the first half of 9f. Judged from reading only |
| **What hangs on the makers?** | The download and new versions, Apple's signature, one small public file for signing in at some services, and where a report goes. Each has a way around it. The table is below |

# The short design

## The words

**Carrier:** what passes sealed pieces on. A page never calls it that. **Home:** the Nonlinear that has the board and decides. **Keeper:** the home, as its carrier sees it. **Place:** a box, a log or a room there. **Door key:** a random key to put into a place or take from it. It opens no text.

## What you get

**In Preferences: "How it gets to your phone and to other people".** First "Only on this Mac", then the ways, each with these five lines in sight:

| | Your Cloudflare account | A server of yours | Straight to this Mac | Another one |
|---|---|---|---|---|
| **Costs** | Nothing on the free plan | What the computer costs | Nothing | Depends on it |
| **Works** | Always | While it is on | While this Mac is awake | Depends on it |
| **Who sees what** | Cloudflare: locked text, its size, when, and from which internet address. Not a word | Whoever runs that computer: the same | Nobody in between. With Tailscale, your Mac's name there gets into a public list | Whoever runs it: the same as Cloudflare |
| **What they could still do** | Whoever has the account can put a false app in front of phones and browsers | The same | Only somebody on this Mac can | The same |
| **If it is gone** | Your work is on your Mac. Phones keep what they had. You set up another one | The same | Phones keep what they had, until your Mac is awake | The same |

**One project can have another one.** The owner's phones always use the main one. **All of it mixes:** Person A on a Cloudflare account, Person B on a server at home, each taking part in the other's things.

**It works when:**

1. Every carrier that we ship passes the same kit. So does a program that somebody else writes from `docs/carrier.md` alone.
2. The finished program holds no address that isn't on our list with its reason. With nothing set up, it calls nobody, and no carrier is filled in beforehand.
3. Two homes with different carriers share ten things both ways, broken off at random, and lose nothing.
4. A home moves to another carrier while 25 people take part. Everybody with a Nonlinear follows without pairing again, and nothing is lost or done twice.
5. A marker word is nowhere in what a carrier stores, receives or writes down.
6. Somebody who has never opened Terminal puts up their own copy at Cloudflare and pairs a phone.
7. A backup from a stranger's place opens on a new Mac with the recovery page, and with nothing else.

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| **Whoever runs a carrier** (a company, a friend) | Read, change, repeat, swap, hold back, keep yesterday's | Stage 2's sealing and order | Holding back. The numbers don't go on then, and "last heard" says since when |
| The same | **Put another app in front of a phone or browser** that loads it from there | The home compares the files each hour. A Nonlinear loads no app from a carrier, only sealed pieces | Stage 2's hole, with every carrier that hands out the app. It stands beside each choice |
| A stranger with the address | Use up a free day, or fill the disk of a server | First the shape, then the door key. A stranger can store nothing. A server has a measure for each internet address, and one for all strangers | At Cloudflare a day without news. At home a slow line |
| A stranger at a server of one's own | Get from there into the network at home | One small program: no shell, no files but its own, it calls nobody. In the container it has no rights and one folder to write in | A hole in the system or in what stands before it. Keeping a server mended is work |
| Somebody in the same network | Try the Mac's door | "Straight to this Mac" opens the **carrier's** door, never the server's. The server keeps `127.0.0.1` and its check of `Host` | The carrier's small surface, with an attack of its own |
| Somebody who sends a false "we have moved" | Lead 25 people to an address of theirs | Only the home can seal it. The new address goes through the check of webhooks (9e, `where_to`), and a private one needs a press | Nothing known |
| **Whoever wrote a carrier for others** | Hide something in it | The kit shows that it works, not that it is honest. So none is trusted with a word, and our list says who made it and whether we have read it | It learns sizes and times, and can serve a false app |
| Whoever has the place of the backups | Read the board, or give back an old one | Locked on the Mac first. Inside stands which it is and from when | Taking them away. The local ones stay |
| **Whoever runs the server with the home** | Read and change everything | Nothing. There the board lies open, as on a Mac | All of it |

## How it works

1. **The way of speaking is the interface,** not a plug-in in the app, because phones and other people's Nonlinears speak to a carrier too. They get its address in the picture or the invitation.
2. **A carrier says what it can do.** `about` lists its parts: `box` (must be there), `app` (hands out the phone's app), `wait` (holds a request until something is there), `log` (one for each shared thing, written once, read by any number), `line` (one open connection for each device), `room` (passes messages on and keeps nothing). What is missing has a slower way: without `line` one asks, without `log` each person gets a box. Without `room` nobody can write in the same page live, and it says "Not over this one".
3. **It says its limits, too:** the biggest piece, how much may wait, how many places, what a day has. "None that I know of" is an answer. **No such number stands in the interface or in the app.** The Mac cuts its pieces and sets its pace by them.
4. **A log and its doors.** Only the home writes there. Each person has a door key of their own to read it. To take somebody out, the home removes that door and makes a new key for the thing. The carrier doesn't note who has read how far, so a reader costs no row. Sealing and signing a log is 9f's.
5. **Boxes stay** for the owner's phones, for mail to the home, and for cloud agents.
6. **Our own program** keeps places in an SQLite file of its own. On a server it has one folder, in the app a port of its own that can be turned on.
7. **Lock on the way** (`https`). Without it a phone has no camera, no app that opens without internet, and no notices. Cloudflare has it. A server gets it from a program in front that fetches certificates, such as Caddy, or from Tailscale. Between two Nonlinears one made at home is enough, because the invitation holds its fingerprint.
8. **Moving to another carrier.** The new one is tried first, then both work side by side. Each one who takes part gets a sealed "We have moved" with the new address and door key. A Nonlinear goes there by itself. The page counts them, and the old place is emptied after a yes.
   **Phones and browsers can't follow by themselves.** Their key can't be copied out, and belongs to the address that the app came from. So each scans once at the new address, after it has sent what still waits. **The one way around it is a domain of one's own:** the address stays, and what is behind it changes. A domain costs money, so it is only named.
9. **One home at a time,** or two agents could have the same issue. Moving the home is a handing over: the old one stops and makes a last backup, the new one checks it, and only then says that it is the home. The old folder opens to be read only.

## Choices

**One program for Cloudflare and for a server, or two?** Cloudflare's own runtime `workerd` is open (Apache-2.0) and can, by its makers' pages, host Durable Objects on one's own machine. So stage 2's program could very likely run there. The same pages speak against shipping it that way today:

| | `workerd` with stage 2's program | A small one of our own in Rust *(my pick)* |
|---|---|---|
| How finished | Keeping objects on the local disk is marked "EXPERIMENTAL; SUBJECT TO BACKWARDS-INCOMPATIBLE CHANGE". So is handing out files. On open lines that sleep, its page says nothing | Ours to keep |
| Is it needed anyway? | No | **Yes.** "Straight to this Mac" and the home on a server need a carrier inside our program |

So there are two programs, and the Rust one does three jobs. The kit holds both to the same behavior. **`workerd` isn't ruled out:** the guide names it with "Not tried yet. It may not work", and Task 3 lets the kit loose on it.

**Other services with a free plan**

| Service | What fits | What it lacks | Verdict |
|---|---|---|---|
| **Supabase** | 500 MB database, 200 connections at once, 2 million live messages a month | It can't hand out the phone's app: without a domain of one's own its functions send pages as plain text. Stage 2's day times 30 is 403,200 of its 500,000 function calls. A live piece has at most 256 KB, and two people who write live without a pause use up a month's messages in 14 hours. **What Supabase does:** it pauses free projects after a week without use | Best for the kit's first guest: people with a Nonlinear, no phones |
| **Deno Deploy** | 1 million requests a month | **It closes six months after 9 October 2026,** by Deno's own post | Out |
| **Firebase (Firestore)** | Its 20,000 writes a day are enough for two phones | Whether door keys can be checked there without a paid program: not looked at | For the kit |
| **Render** | Runs our own program | Free, it sleeps after 15 minutes and its files don't stay | Only paid, as a server of yours |

**A phone straight to the Mac: how the lock gets there**

| Way | For | Against | |
|---|---|---|---|
| **Tailscale's `serve`** *(my pick, first)* | A real certificate. It hands on to a port on `127.0.0.1`, so nothing of ours listens on a network | An app on each device. **Tailscale's rule:** the free plan is "only suitable for non-commercial use", up to 6 users. The Mac's name there gets into a public list | **Yes** |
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
| **A copy that is always up to date,** to read | A job that follows the log and writes plain tables | **Yes,** after 9e |
| **Backups to a place of one's own** | They are made and checked already. Missing: a lock, and sending | **Yes,** first of the three |

**Another folder or drive.** A second disk at the Mac works. **A network drive is a fact, not a rule of ours.** SQLite's makers say "WAL does not work over a network filesystem", and Nonlinear needs WAL so that many can read while one writes. If the drive says so, the start is refused already. What works is offered: backups there, or the home on that very computer. Else: "Use it anyway. It can break the database."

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

- **Run a carrier for others,** also not for trying.
- **Keep a home at two places at once.**
- **Take changes from the copy in a database.** They come through the API of 9e, where the rules are.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. **The first three ways** | Cloudflare with stage 2, then a server of yours, then straight to this Mac | As recommended |
| 2. **May Nonlinear take a key for Cloudflare, once,** so that nobody needs Terminal? Until now it was never to touch a sign-in there | Yes. Used once, never saved, and Terminal stays beside it | Only with Terminal |
| 3. **Phones scan once more after a move.** You asked that nothing has to be paired again. For Nonlinears that holds, for phones only with a domain of one's own | Accept it. The page says it before the press | As recommended |
| 4. **When is the home on a server built?** | A stage of its own, after 10 and the first half of 9f. The check on Linux comes earlier | As recommended |
| 5. **A copy in a database of one's own?** | Yes, after 9e. Backups to a place of one's own come first | As recommended |
| 6. **A finished container in this project's name?** It hangs on us, and needs a new version whenever something in it has a hole | Yes, with the guide to build it beside it | Only the guide |
| 7. **The yes for each way** (Tasks 9 and 20) | Asked for each by itself, with what the attack found | It stays "Not yet" |

# What can be set

The first choice is in bold. "Folded" means under "More options".

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| How it gets to your phone and to other people | **Only on this Mac** / the four ways | The five lines of each way | In sight | 8 |
| For this project | **As everywhere** / another way | The same | The project, folded | 8 |
| Straight to this Mac, through | **Tailscale** / my own network / a tunnel | "Whoever is in that network can try the door." A tunnel: "Everybody can try this door." | In sight once on | 6 |
| Limits of this carrier | **What it says** / my own / none | "It may stop until its next day." Paid: "Its company can then bill you." | In sight, it can be money | 8 |
| Backups also to | **Nowhere** / an address and a key; **locked** / not locked | "Without the recovery page nobody can open them, you neither." Not locked: "Whoever has that place can read your whole board." | In sight once on | 11 |
| A copy in my database | **None** / an address, with a tick for each kind | "Whoever can read that database can read this." "Conversations can hold keys." | In sight | 12 |
| Where the data lies | **This Mac** / another folder | "If that disk is away, Nonlinear can't open." | Folded | 10 |

# The build plan

## Global Constraints

Those of 1b and stage 2 hold, and:

- **A carrier is never trusted.** No task may give one a word, a name, or a decision, whoever runs it.
- **One client, no special cases.** `OverHttp` speaks to every carrier, and what differs comes from `about`, also each limit, which can be "none". A test looks for names of companies in `carry/`.
- **What isn't in the kit isn't promised.** A change to `carry/1` changes `docs/carrier.md`, the kit and both programs in one pull request. The number goes up if an old side can't go on, and a home speaks the last two.
- **`crates/server` keeps listening on `127.0.0.1` only.** The carrier in the app has a port and an address check of its own.
- **The kit** speaks to another address than `127.0.0.1` only when a person types it.
- **A company's rule** stands beside the choice, with link and day. It stops nobody.
- A task that makes a setting brings its row for the table of stage 13. A new package gets its license and documentation read first (`object_store` 0.14.3 is MIT or Apache-2.0).

## Review Focus

1. **A carrier that passes the kit and still loses a piece.** Pinned in Tasks 1 and 5.
2. **"Straight to this Mac" gives somebody the server's door** in place of the carrier's. Pinned in Task 6.
3. **A move is cut off in the middle.** Pinned in Task 7.
4. **The key for Cloudflare lands in a log, an error or a backup.** Pinned in Task 4.
5. **Two homes think that they are the home.** Pinned in Task 19.

## File Structure

```
docs/carrier.md                   the interface on one page (Task 1)
docs/hosting.md                   a guide for each way, and what hangs on the makers (Tasks 2, 8)
docs/addresses.txt                every address in the program: who asks, why, how to change it (Task 2)
docs/security/carriers.md         the threat model, a part for each carrier, and what the attacks found
crates/wire/src/carry.rs          the types of carry/1
crates/server/src/carry/          mod.rs (Carrier)  over_http.rs  used.rs (counts what a day has cost)
crates/carrier/src/               lib.rs door.rs boxes.rs logs.rs lines.rs rooms.rs files.rs keeps.rs main.rs
crates/carry-kit/src/             main.rs, one file for each part, liar.rs (a stand-in that sits before any carrier)
crates/server/src/put_up.rs       puts the program up at Cloudflare with a key that is used once
crates/server/src/moving.rs       crates/core/src/{carriers,copy_out}.rs
deploy/                           Dockerfile compose.yml nonlinear-carrier.service
```

## What can run side by side

```
before stage 2     1 the interface and the kit ─┬─ stage 2, in its new words ───────────────┐
                   2 what hangs on the makers   │                                           │
                                                └─ 3 trials                                 ▼
right after it     5 a server of yours ─ 6 straight to this Mac ─┬─ 7 moving ─ 8 the page ─ 9 attack, the yes
                   4 Cloudflare without Terminal ────────────────┘
before 9f          1b logs, lines and rooms, in both programs
any time after 1b  10 another folder · 11 backups elsewhere            after 9e: 12 the copy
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
pub struct CarrierLimits { pub piece: Option<u64>, pub waiting: Option<u64>, pub places: Option<u64>, pub stored: Option<u64>, pub day: Option<DayLimits> }
pub struct DayLimits { pub requests: Option<u64>, pub rows: Option<u64>, pub used: Option<Used>, pub ends_at: Ms }      // 9f's "Count"
pub struct PlaceId(String);                    // 32 random bytes as letters. Says nothing, not even whose
pub enum PlaceKind { Box, Log, Room }          pub struct DoorHash { pub hash: [u8; 32], pub may: May }      pub enum May { Take, Put, Both }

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

`Frame` is stage 2's (its Task 5). **Of the open head a carrier reads only place, series, number, piece and `fresh`,** and hands on whatever else stands there, so 9f can add its sender. In the kit a frame has random bytes in place of sealed text, because a carrier can't tell. `carry-kit <address>` runs everything that `about` names, over the address alone, so a carrier can be written in any language.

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
- [ ] **Step 3: The liar.** `carry-kit liar <address>` stands before any carrier and repeats, drops, swaps, delays, mixes places and gives back yesterday's state. Stage 2's Tasks 8 and 13 use it in place of a stand-in of their own.
- [ ] **Step 4: Implement** `OverHttp` and the Rust carrier with boxes in memory, until the kit passes. It is stage 2's stand-in and becomes the real one in Task 5. **Show that the kit bites:** ten breaks, each seen by its own test. Run: `cargo test -p nonlinear-carry-kit`. Expected: all pass.
- [ ] **Step 5:** An agent that has seen only `docs/carrier.md` writes a tiny carrier in another language. Where it has to ask, the page is mended. **Commit:** `git commit -m "wire, server: one way of speaking for everything that carries sealed pieces"`

### Task 1b: Logs, open lines and rooms

**Before 9f's Task 6b,** and before live pages for one person with two devices. **Files:** Modify: `online/src/`, `crates/carrier/src/{logs,lines,rooms}.rs`, `crates/carry-kit/`, `docs/carrier.md`. Test: the kit.

- [ ] **Step 1: Read 9f as it is by then,** and correct the interface where it needs more. The table "What this plan needs from a carrier" there is the measure.
- [ ] **Step 2: Write the failing tests** into the kit: a frame is written once, whether 2, 5, 25 or 100 read it, and a reader costs no row; who was away gets exactly what they missed; who came later gets from where their door begins; a door that is taken away ends that line within a second; one line hears of all places of a device, takes its mail and says what is looked at; it sleeps and wakes without losing anything; a room keeps nothing, and passes each message on once, in one order with a number, to those on the home's list; 100 in a room where 5 write; one slow reader holds up nobody; a line that breaks 20 times.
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
| **(owner)** Can a program put up the online copy by Cloudflare's calls alone, with the SQLite object and the setting that turns logs off? | Files, program and keys are described. *An SQLite object, and logs: not on that page* | Terminal, with each line to paste |

- [ ] **Step 1: On this Mac,** the rows that need nobody. **Step 2 (owner): Yes or no** to the three with an iPhone or an account, with made-up words and an empty place. **Step 3: Write down** what happened. **Commit:** `git commit -m "docs: record what the trials of the carriers showed"`

---

# Part two: right after stage 2

### Task 4: Cloudflare without Terminal

**Waits for** the owner's answer to question 2, and the trial. **Files:** Create: `crates/server/src/put_up.rs`. Modify: `crates/wire/src/window.rs`, `online/`. Test: `crates/server/tests/put_up.rs` against a stand-in for Cloudflare's calls. **Interfaces, produces:** `WindowOp::{PutUp { account }, TakeDown { account }}`; the key comes through the pane that the app draws, never through the page, as `OnceKey`, a type that can't be printed or saved.

- [ ] **Step 1: Write the failing tests:** a marker word as key is in no log, error, event, answer, file, backup or crash; it is gone after the last call, also when one fails; each step can fail and the next try goes on; other programs in that account are named first and never touched; what is put up is byte for byte what `npm run deploy` puts up, with logs and preview addresses off; a new version goes the same way and asks for a new key; "Take it down" takes away only ours, after a yes; at the end stands "Delete the key now", with the link.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server: put up the online copy with a key that is used once"`

### Task 5: A server of yours

**Files:** Modify: `crates/carrier/src/`. Create: `deploy/{Dockerfile,compose.yml,nonlinear-carrier.service}`. Modify: `ci.yml` (built and tested on Linux, both kinds of chip). Test: the kit, `crates/carrier/tests/on_its_own.rs`. **Interfaces, produces:** the program `nonlinear-carrier` with three settings: `CARRIER_FOLDER`, `CARRIER_PORT`, `CARRIER_KEEPERS` (a file with the fingerprints of the homes that may use it, one line each).

**Several homes may share one.** Each has only its own places, and whoever runs it learns no more than Cloudflare would.

- [ ] **Step 1: Write the failing tests:** the whole kit, on disk; killed 500 times in the middle of puts and exchanges, nothing that was answered is lost; the disk is full: refused in words, and it goes on when there is room; the clock jumps by a year; two homes on one carrier can't see, count or fill each other's places; the measure for each home is a setting, "none" at first; 10,000 wrong keys from one address don't slow the others down, and leave no row; it takes the caller's address only from the program in front; it calls nobody; an update keeps all places; it runs without rights, and only its folder can be written; its log has no place, address or size of a piece.
- [ ] **Step 2: Run, implement, run.** SQLite as in the core: WAL, `synchronous=FULL`, one writer.
- [ ] **Step 3: Three ways to start it,** each tried on a fresh Linux: the container with Caddy beside it (`compose.yml`, where one types only the domain and the fingerprint), one file with systemd (also on a NAS with an ARM chip), and behind Tailscale. Caddy's license and documentation are read first. **Commit:** `git commit -m "carrier: run on a server of one's own"`

### Task 6: Straight to this Mac

**Files:** Create: `crates/app/src/straight.rs`. Modify: `crates/carrier/src/lib.rs`, `crates/server/src/carry/mod.rs`, `quit.rs`, `outside.rs`. Test: `crates/app/src/straight_tests.rs`, `crates/server/tests/straight.rs`. **Interfaces, produces:** `Straight { through: Through, port: u16 }`, `enum Through { Tailscale, MyNetwork { cert: Fingerprint }, Tunnel }`.

The carrier of Task 5 runs inside the app, on a port of its own. Its file is in no backup: bundles are made anew, and mail stays with its sender until the home has it (stage 2).

- [ ] **Step 1: Write the failing tests:** off, nothing listens; on, there is a second port, and no call of the server can be reached there: each is tried with every key there is, the window's too; with Tailscale and a tunnel it listens on `127.0.0.1` alone, with "my own network" only on the address that was picked; the certificate's fingerprint is in the invitation, and a false one is refused before a word is said; the network changes or the Mac sleeps: it says "Not reachable right now" and comes back; `tailscale` isn't there, isn't signed in, or has no certificates turned on: each has its sentence; Nonlinear runs `tailscale serve` only after a press that shows the whole command, and takes back only what it set itself; Tailscale's rule stands beside the choice.
- [ ] **Step 2: Run, implement, run.** With "my own network" a phone works only if Task 3 says so. **Commit:** `git commit -m "app: let phones and people reach this Mac without anybody in between"`

### Task 7: Several carriers, and moving

**Files:** Create: `crates/core/src/carriers.rs`, `carriers.sql`, `crates/server/src/moving.rs`. Modify: `post.rs`, `crates/server/src/homes/ask.rs` (9f), `web/src/phone/`. Test: `crates/server/tests/moving.rs`. **Interfaces, produces:** tables `carriers(id, name, address UNIQUE, is_main, made_at, ended_at)`, `moves(id, from_carrier, to_carrier, began_at, ended_at)`, `moved(move_id, place, went_at, PRIMARY KEY(move_id, place))`; `projects.carrier_id`; a kind of sealed message, `Moved { address, place, door, cert }`; `WindowOp::{Carriers, AddCarrier, TryCarrier, MoveTo { carrier }, EndMove}`. Door keys stay in the Keychain.

- [ ] **Step 1: Write the failing tests:**
```rust
nothing_moves_before_the_new_one_was_tried()             // about, a place, a piece there and back, the app's files
both_work_until_everybody_is_there()                     // 25 homes that take part, each asleep at another time
what_was_put_into_the_old_one_after_the_move_still_arrives_once()
a_move_cut_off_anywhere_goes_on()                        // 200 hard stops, on either side
a_move_can_be_turned_round()                             // and those who had gone come back without pairing
a_moved_message_counts_once_and_only_from_the_home()     // repeated, old, and by the liar
a_private_address_waits_for_a_press_on_the_other_side()  // and an address of clouds' sign-ins is never called
a_phone_says_scan_once_and_sends_what_waits_first()      // its old copy can be read until then
the_old_one_is_emptied_only_after_a_yes_that_names_who_hasnt_moved()
the_old_one_is_gone_already()                            // nobody can be told: the page says so, and makes invitations anew for all with one press
a_project_with_a_carrier_of_its_own_stays_when_the_main_one_moves()
two_homes_with_different_carriers_share_both_ways()      // ten things, broken off at random
```
- [ ] **Step 2: Run, implement, run.** Expected: 12 passed. **Commit:** `git commit -m "core, server: move to another carrier without losing anybody"`

### Task 8: The page, the setup and the guides

**Files:** Create: `web/src/screens/preferences/how-it-gets-there/`. Modify: `web/src/screens/{project,preferences}/`, the setup of stage 13, `docs/hosting.md`. Test: `web/tests/how-it-gets-there.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes.
- [ ] **Step 2: Write the failing tests:** the five lines of each way are in sight without a press; a way that hasn't had its yes says "Not yet"; "Another one" takes an address, asks it what it can do, and says in words what won't work over it; what a day has cost so far, or "This one has no daily limit"; who has moved and who hasn't; "Try it" sends a piece there and back; keyboard, VoiceOver, 960 by 640, light and dark.
- [ ] **Step 3: The setup asks two things.** "Where do you want to see it?" with "Only on this Mac" (at first), "On my phone, too", "With other people". Only after one of the last two: "Where should it pass through?" **Without Terminal comes first:** Cloudflare with the key that is used once, or Tailscale if it is there already.
- [ ] **Step 4: `docs/hosting.md`,** one part for each way: what you need, each step with what you should see, what it costs, who sees what, how to end it. Somebody who isn't a programmer tries the first one from the page alone. Then the carriers that others wrote: by whom, with which parts, and whether we have read them. **Commit:** `git commit -m "web, docs: choose how it gets to your phone and to other people"`

### Task 9: Prove it, attack it, and the yes *(for each way by itself)*

**Files:** Create: `docs/notes/carriers-results.md`. Modify: `docs/security/carriers.md`

- [ ] **Step 1: Before Tasks 4 to 7 are built:** the table "The attacks first" in full in `docs/security/carriers.md`, a part for each way, a test for each line. An agent of another model family names what is missing.
- [ ] **Step 2: Prove:** the seven points of "It works when", as far as they are built, 20 times each. With 2, 5 and 25 people, and stage 2's long day over each carrier.
- [ ] **Step 3: A fresh agent for each way,** then one of another family. *Server:* fill it, stop it, read another home's places, get out of the container. *Straight:* reach the server's door, act as the window, get in from a web page. *Without Terminal:* get the key. *The kit:* write a carrier that passes and still cheats, and say what it gained. Only against copies on this Mac. Each finding: a failing test, the repair, the same attack again.
- [ ] **Step 4 (owner): Say yes to one page for each way.** Then a test copy first, and one full day. **Commit:** `git commit -m "docs: record what the attack on the carriers found"`

---

# Part three: where the data lies

### Task 10: Another folder or drive

**Files:** Modify: `crates/core/src/home.rs`, `crates/app/src/start.rs`, `web/src/screens/preferences/backups/`. Test: `crates/core/tests/home.rs`

- [ ] **Step 1: Write the failing tests:** moving to another folder is a copy that is checked, then a switch, and the old one stays until a yes; cut off anywhere there is one whole folder; the disk is away at the start: "Connect that disk", and nothing new is begun; a network drive is known as one, with SQLite's words, link and day, and what does work; "Use it anyway" does what Task 3 found; a folder that iCloud keeps in step has its sentence, too.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, app: keep the data on another disk"`

### Task 11: Backups to a place of one's own

**Waits for** 1b's Task 17. **Files:** Create: `crates/server/src/backups_away.rs`, `crates/core/src/backup_lock.rs`. Modify: `jobs.rs`, the page for backups. Test: `crates/core/tests/backup_lock.rs`, `crates/server/tests/backups_away.rs` with a small stand-in that speaks S3 and can fail. **Interfaces, produces:** `lock(file, to: &PublicKey) -> LockedFile`, `unlock(..)`, HPKE of stage 2 in its base mode, in pieces; `RecoveryPage { key, made_at, what_to_do }`, shown once, to print or save.

- [ ] **Step 1: Write the failing tests:** what leaves is locked, and a marker word isn't in it, nor in a file's name; one changed bit, a missing piece, two pieces swapped, an older one in place of a newer: each is said; **on a Mac with nothing but the app and the recovery page the board comes back,** with its files; nothing is sent before the page was saved or "I have it" was pressed; the hourly backup never waits for it, and a day of failures is told; attached files go once; how many stay there is a number of its own; only what we put there is taken away, and only after the newer one was checked; the key for the place is in the Keychain and in no backup.
- [ ] **Step 2: Run, implement, run.** With `object_store`: whatever speaks S3, and WebDAV. A NAS that shows up as a folder can be the second folder already. Not Litestream: it takes over when SQLite folds its log in, and our safe start rests on doing that ourselves. **Commit:** `git commit -m "core, server: send locked backups to a place of one's own"`

### Task 12: A copy in a database of one's own

**Waits for** 9e. **Files:** Create: `crates/core/src/copy_out.rs`, `copy_out.sql`, `crates/server/src/copy_out.rs`, `docs/copy.md`. Test: `crates/server/tests/copy_out.rs` against a real Postgres in CI. **Interfaces, produces:** a schema `nonlinear` with plain tables and names in place of numbers, and a line that says "up to"; `CopyOut { to: Address, what: Vec<CopyKind> }`; `Store::changes_for_copy(since: i64, what: &[CopyKind]) -> CopyStep`.

- [ ] **Step 1: Write the failing tests:** after 300 random changes the copy says the same as the board, and the same as one made anew; a change is there within 10 seconds; "up to" and its rows are one step, so a reader never sees half; the database is away for two days: it catches up, and nobody waits; no key, no folder of the Mac, nothing marked "Only me" and nothing that isn't ticked is in it; it touches only its own schema, and refuses one that somebody else filled; "Make it anew" puts right what somebody changed there, and a new version does it by itself; the address is checked like a webhook's, and one without a lock on the way needs a press.
- [ ] **Step 2: Run, implement, run.** Postgres, so Supabase too. Beside it: "This is a copy. What you change there doesn't come back." **Commit:** `git commit -m "core, server: keep a copy in a database of one's own"`

---

# Part four: the home on a server. A stage of its own

**How big, from reading the code of 2026-12-27.** `crates/core`, `crates/server` and `crates/non` have 42,000 lines and know nothing of windows, as the design wanted. Only `crates/app` (6,700 lines) is made for the Mac throughout, and it stays on the Mac.

| Place | What is made for the Mac |
|---|---|
| `core/src/home.rs`, `room.rs` | The everyday folder; the numbers for free room have other types on Linux |
| `server/src/downloaded.rs` | Apple's mark for downloads. Linux doesn't allow such a name, so the call fails, and then no file is handed out |
| `server/src/watch.rs` | One bit says whether a disk belongs to this Mac. **On Linux that bit means something else** (`relatime`), so a network drive would pass |
| `server/src/git.rs`, `non/src/follow.rs` | Goes around Apple's stand-in for `git`; hears when a program ends (there is another way for Linux, which no test has ever run) |
| `server/src/desk.rs`, the Keychain | 16 things that only a Mac can do, such as notices and the Finder; the keys. Tasks 15 and 16 |
| `ci.yml` | Every job for Rust runs on macOS |

**That is the small part.** The big one: whoever reaches `127.0.0.1` with the window's key is the owner, and the agents' folders, `git`, programs and sign-ins are where the board is. On a server neither holds.

### Task 13: The core on Linux *(with stage 10, which needs `non` there)*

- [ ] **Step 1: Write the failing tests** for each row but the last three, each run on both systems, and turn on a job on Linux for `core`, `wire`, `server`, `non` and `proof`. **Step 2: Implement.** The proofs with the real programs run there too: one issue, 200 programs, one claim. `cargo test --workspace --exclude nonlinear-app --locked` passes on both. **Commit:** `git commit -m "core, server, non: build and pass on Linux"`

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

## The screens that have to be drawn

"How it gets to your phone and to other people" in all its states, each way step by step, moving (also on the phone), "What hangs on the makers", the setup's two questions, the place for backups with the recovery page, another folder, the copy. Later the home on a server.

**For later:** a carrier for Supabase or Firebase; a home on Windows; changes that come back from the copy; a native app for the phone, which could keep its key through a move.

## Read for this plan, on 2026-12-27

Pages were read through a tool that sums up, so **read again what a task rests on before it begins.** The code was read directly.

- **`workerd`:** `README.md` and `src/workerd/server/workerd.capnp` in `github.com/cloudflare/workerd`; `workerd.dev/docs/` with `limitations/`, `cloudflare-compat/`, `security/`, `services/durable-objects/`; `developers.cloudflare.com/changelog/post/2026-12-03-workerd-self-hosted-durable-objects/`.
- **Cloudflare,** `developers.cloudflare.com`: `/durable-objects/platform/pricing/`, `…/limits/`, `/durable-objects/best-practices/websockets/`; `/workers/static-assets/direct-upload/`, `/workers/configuration/multipart-upload-metadata/`, `/workers/platform/deploy-buttons/`; `/fundamentals/api/reference/permissions/`.
- **Other services:** `supabase.com/pricing` and `supabase.com/docs/guides/` with `realtime/limits`, `functions/limits`, `platform/manage-your-usage/realtime-messages`; `deno.com/blog/cloudflare`, `deno.com/deploy/pricing`; `firebase.google.com/docs/firestore/quotas`; `render.com/docs/free`; `docs.turso.tech/features/embedded-replicas/introduction`.
- **SQLite:** `sqlite.org/useovernet.html`, `/wal.html`, `/howtocorrupt.html`. **Litestream:** `litestream.io/how-it-works/`.
- **The way in:** `tailscale.com/pricing`, `/kb/1312/serve`, `/kb/1153/enabling-https`; `caddyserver.com/docs/automatic-https`; `developer.mozilla.org` on secure addresses.
- **Not found or not read:** the limits of Val Town, PartyKit and ntfy.sh; whether places for S3 want a card; Caddy's license; Apple's page on notices, whose text our tool didn't get.

