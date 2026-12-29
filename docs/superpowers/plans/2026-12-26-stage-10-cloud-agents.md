# Stage 10: cloud agents. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent that runs in the cloud, on a computer of Anthropic or OpenAI, claims issues, reports and asks questions like every other agent, without ever getting further than one agent may, and without the Mac being on the internet.

**Architecture:** The command `non` gets a second way to reach Nonlinear. When it finds a *ticket* in its surroundings instead of a server on the same computer, it seals each call for the Mac and puts it into a box at the online copy of stage 2. The Mac takes it out, checks it against what this one ticket allows, does it through the core as that crew member, and seals the answer. The online copy knows no more than with phones.

**Tech Stack:** that of stage 2: the same online program, the same sealing (HPKE), the same order of messages. `non` built for Linux, without anything else that would have to be installed.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 1.6 (points 4 and 5), 2.1, 2.4, 2.6 to 2.9 and 2.13 (stage 10). It builds on `2026-12-26-stage-2-the-phone.md` (the online copy, sealing, order, the post office on the Mac), Task 2 of `2026-12-26-stage-9e-connections.md` (reach) and `2026-12-26-stage-3-github-in-full.md` (pull requests).

**In plain words, for the owner:** some agents don't run on your Mac but on their company's computers. Today they can't see your board. After this stage you press "Let a cloud agent in", choose which of your agents it is and which team it may see, and get a piece of text, the ticket. You paste it into that company's settings page. From then on that agent can take issues from that one team and report back. It can never do what is yours. At first it can't mark anybody's work as checked, and what it learns waits for your yes; both can be set at its ticket. One press ends the ticket. While your Mac sleeps, it can't take new issues, but what it wants to tell you waits. **You need this only if a project of yours really uses agents in the cloud.** Nothing goes on the internet for it until it has been attacked by an agent who didn't build it, and until you have said a yes of its own. The yes for the phone doesn't count for this.

# The short design

## What you get

**On the Mac:** a page "Cloud agents". For each ticket: whose it is, which team, until when, where it works right now, what it did today, and "End it". **In the crew:** a cloud agent looks like every other agent, with a small cloud beside its name, and its claims, questions and handoffs are where everybody's are. **In the cloud:** the same `non` with the same words and exit codes, so the same instructions work.

**It works when:**
1. A cloud agent claims an issue at the same moment as an agent on the Mac, 1,000 times, and exactly one of them has it each time.
2. With the Mac awake, a claim is answered within 10 seconds, usually.
3. Whoever steals the ticket can read one team's issues and act as that one agent, and nothing else. A test tries every call there is.
4. A ticket that was ended opens nothing from the press on, also after an old backup is put back.
5. A claim that waited while the Mac slept isn't made hours later behind the agent's back.
6. A marker word in an issue is nowhere in what the online copy stores, receives or writes down, as in stage 2.
7. Four cloud agents and two phones on a full working day use less than 30% of the free requests and rows.

## The attacks first

A container is the computer in the cloud that a company lends an agent for a piece of work. **The whole design starts from this: whatever is in the container can be read by the agent, and by whatever the agent was talked into.** Claude's page says of its variables that anybody who uses the environment can read them, and Codex hands them to every program. But both companies now have a second place, a *network secret*: it never enters the container, and the company's own proxy puts it into requests to one address on their way out. So the way in is cut in two halves, and one alone opens nothing.

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| Somebody who has read the ticket (a hostile package in the container, a page that talked the agent into showing it, somebody with the settings page) | Come in as that agent from anywhere | The ticket is only one half. The other, the door key, isn't in the container, so what was read there can't be used from elsewhere. A ticket is for one agent, one or a few teams, and seven days. At most two containers at once. The first one from a ticket needs the owner's yes. Every new one is a line in the inbox. The Mac counts what it does and stops at a day's measure | **Inside that container, or with both halves: until it is noticed, they read the open work of those teams and act as that agent.** So the page says: give a ticket only teams whose words could be in a stranger's hands |
| The same | Do what is the owner's, or check work | What a cloud agent may ask for is a type, `CloudOp`. The rest can't be put into words | Nothing known |
| The same | Spread to the Mac: write a comment, handoff or fact that a *local* agent reads and follows. That agent runs with the owner's rights | All that comes from the cloud is outside text for agents on the Mac, marked "from the cloud". Facts for the shared brain wait for the owner's or a local agent's yes, unless the owner has set "At once" at that ticket; then they carry the mark "from the cloud" in every brief. Files carry the Mac's mark for downloads and are never opened by themselves | An agent that follows a text although it is marked. **This is the worst thing that can happen here,** and the attack in Task 12 tries it first |
| The same | Make a mess: a thousand issues, comments, claims | A day's measure for each ticket, at first 300 changes, 20 new issues, 20 files, 30 claims. One press on "Undo what it did since" (stage 5) | A small mess |
| A text in the repository or an issue | Talk the cloud agent into sending the board's words elsewhere | The company's own list of allowed addresses, which the setup text asks to keep short. What the agent never got it can't send: only its teams, no paths, no names of accounts | The words of those teams, if the owner allowed "all addresses" there |
| The online copy, or whoever reads it | Repeat, leave out, swap, keep yesterday's | Stage 2's order: every container has counters of its own, and each message is sealed with its head. A container that was set back to an earlier state is known by it and has to come in anew | It learns that there are cloud agents, when they work and how much |
| A stranger with the address | Use up the day's allowance | As in stage 2: refused before anything is read; the Mac slows down and says so | A day without phone and cloud agents, at no cost |
| Somebody who changes `non` on its way into the container | Get everything that this agent gets | It comes from our own online copy, and the setup text holds its fingerprint, which the Mac worked out from its own file. One changed bit, and the setup stops | Whoever controls the settings page can change that text too |
| Anthropic, OpenAI | Read all that the agent reads | Nothing. It is their computer and their model. The same words reach them when their agent works on the Mac | As with every agent of theirs |

## How it works

1. **The ticket and the door key.** The ticket is one line, `nlt1.` and letters: the address, a box, the Mac's public key and a secret. It is most of what a phone reads from the picture in stage 2, but it works more than once, until it ends. It goes into the company's settings as the variable `NONLINEAR_TICKET`. The door key, without which the online copy gives and takes nothing, goes into the same settings as a network secret for our address alone. The same door key opens the ticket's box and those of its stays, because there is only this one place for it. `non` prints neither, and takes the ticket out of the surroundings of what it starts.
2. **A stay.** The first `non` in a new container makes a key pair there and says hello, sealed with the ticket's secret. The Mac answers with a box for this stay alone. From then on both sides seal with the stay's own keys, as with a phone. A stay ends 12 hours after its last sign, when the ticket ends, or when the owner ends it. The first stay of each ticket waits for "Yes, that's my agent" on the Mac or the phone. `non` prints six digits that the owner finds in the agent's first lines and can compare.
3. **Set back or copied.** Companies save a container's disk and start several from it. So each start should be a stay of its own. `non` keeps its keys beside the number that Linux gives each start (`boot_id`), and says hello again if that number is another one. That is a help and no proof, because a computer that was saved while it ran keeps its number. What counts is the Mac: two that send under the same counter are noticed there, both stays end, and each `non` says hello again by itself.
4. **Calls that need an answer** (`claim`, `next`, `view`, `brief`): `non` sends, and the online copy says right away when the Mac last looked. **If that was more than 20 seconds ago, the Mac isn't there, and nobody waits for it:** `non` tries for 5 seconds, as on the Mac, says the sentence that every agent knows ("Nonlinear isn't running. Carry on with your work and try again later.") and exits with 1. Only if the Mac is there does the online copy hold the line for its answer, 20 seconds at most, once. The Mac looks every 5 seconds while a stay is alive, and every 15 otherwise. If no answer comes in that time, it is the same sentence and the same 1. Such a call carries a time after which it is no longer wanted. The Mac throws it away then, so no claim is made that nobody knows of.
5. **Calls that can wait** (`comment`, `handoff`, `ask`, `stuck`, `done`, `create`, `unclaim`, `prove`, `attach`): if the Mac isn't there, `non` says so within 5 seconds: "Your Mac isn't answering right now. This is kept and will be done when it is back." It exits with 0. If it is there, `non` waits for its answer as above, and says the same if none comes. It waits in the box as long as it takes. If the claim has ended meanwhile, a handoff goes in as a comment, as for phones.
6. **Signs of life.** There is no folder to watch. With hooks the sign goes at most every 5 minutes, in the 2 seconds that hooks have, without waiting for an answer. Without hooks the limit is 2 hours, as for every agent of whom Nonlinear sees nothing (part 2.6 of the design). While the Mac sleeps no clock runs, so a cloud agent loses nothing overnight, and on waking each claim gets its fresh 30 minutes.
7. **What it is told.** Lists, issues and briefs of its teams, made with its reach (9e, Task 2). Without: folders of this Mac, account labels, usage, who is on shift elsewhere, other teams' facts. Pictures and files up to 6 MB, when it asks.
8. **Pull requests** go by the company's own way to GitHub, and stage 3 sees them on the issue. `non pr` isn't offered there: in Claude's cloud, `gh pr` is refused, by its own page.

## Choices

| How a cloud agent reaches the Mac | For | Against | |
|---|---|---|---|
| **`non`, sealed, through the online copy** *(my pick)* | No new door. The same command and rules as for all. Nobody in between can read | The Mac must be awake for a claim. Up to 10 seconds for an answer | **Yes** |
| Tools at an address on the internet (a remote MCP server), as Linear has | Nothing to install, works for agents that can't start a program | The online copy would have to read and write plain text, know rules and hold keys. That undoes stage 2 | No |
| Through GitHub: issues or comments as letters | Every cloud agent can reach it already | In a public repository everybody reads along. Slow, and a claim isn't safe there | No |
| A tunnel to the Mac | Simple | The Mac is on the internet | Not here. The owner can open such a door for what they tick (9e, Task 15b) |

| Where the ticket lies | | |
|---|---|---|
| **Two halves:** the ticket as a variable, the door key as a network secret *(my pick)* | Whoever reads the variable can't use it from elsewhere. Claude and Codex both have such a place, by their pages of today | Two things to paste. Not tried yet (Task 1) |
| All in one variable | One thing to paste, works everywhere | The agent can read it, and whoever has it can use it anywhere. *Only for a company without network secrets, and then the page says so* |

**A day against the limits,** four cloud agents for 8 hours beside the two phones of stage 2, each with 30 calls an hour:

| | Requests of 100,000 | Rows written of 100,000 |
|---|---|---|
| Stage 2, by its own table | 13,440 | 17,760 |
| Calls: 4 × 8 × 30 = 960, each sent and waited for; in and out, there and back | 1,920 | 3,840 |
| Signs of life: 4 × 8 × 12 = 384, one way | 384 | 768 |
| The Mac looks every 5 instead of 15 seconds for these 8 hours | 3,840 | 0 |
| **Together** | **19,584 (20%)** | **22,368 (22%)** |

The object that holds the boxes is already counted as awake all day in stage 2 (85%), and a request that waits is not computing, by Cloudflare's page on limits. All of this is worked out, not measured. Task 11 measures it with stand-ins, and Task 13 for real.

## What it won't do

- **Start an agent in the cloud.** The owner does that where they always do, or the company's own schedule. (With an API key it can be started from Nonlinear: see [API keys, and agents in the cloud](2026-12-27-api-keys-and-cloud-agents.md), part B. Those runs have no ticket and see nothing of the board, so they need neither this plan's way in nor its online copy.)
- **Make an agent wait for the Mac.** It is told in one sentence and works on.
- **Hold a claim for somebody who asks while the Mac sleeps.** Whoever wants to be sure starts the agent while the Mac is awake. An agent keeps what it had.
- **Let anybody in who isn't the owner's own agent.** Other people, and their agents, are 9f, Task 13b.
- **Work without its address.** Both companies let one choose which addresses an agent reaches. Ours has to be on that list, and it is the only one that this stage needs.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. Is it built at all? | **Only if one of your projects uses agents in the cloud.** If all your agents run on the Mac, this gives you nothing but one more thing to look after | It isn't built. Such a project stays where it is |
| 2. The yes to go live (Task 13) | Asked at the end, with what the attack found. It doesn't follow from any other yes | It never goes live |
| 3. Which team does a cloud agent see? | One, whose words wouldn't hurt if a stranger read them. A public project is ideal | None is chosen beforehand. You have to pick |
| 4. How long does a ticket live? | Seven days. Then you make a new one, which takes a minute. Any other time, or no end, is there | Seven days |
| 5. May it write facts into the shared brain, or check others' work? | Facts wait for a yes. Checking: not at first | As recommended |
| 6. ~~May it start by itself at night?~~ | Answered on 2026-12-28: yes, at any hour after its first stay had your yes, with a line in the inbox. Nothing rests at night unless you turn on "Quiet hours" under "More options" ([More AI programs](2026-12-27-more-ai-programs.md)) | |

# What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options". All stand at the ticket, under "Cloud agents".

| Setting | Choices | What can go wrong | Task |
|---|---|---|---|
| This ticket is good for | **7 days** / another number / No end | "Whoever gets hold of the ticket can act as this agent until it ends." In sight | 3 |
| How much it may do in a day | **300 changes, 20 new issues, 20 files, 30 claims,** each any number or "No limit" | "A misled agent can make a bigger mess before you see it." | 3 |
| Containers at once | **2** / another number | | 3 |
| A stay ends after its last sign | **After 12 hours** / another number / Never by itself | "One that is gone keeps its issues until you end it." | 3 |
| May check others' work | **No** / Yes | "Nobody on this Mac has seen what it ran." In sight | 3 |
| Facts for the shared brain | **After my yes** / At once | "Every agent reads them before it starts." In sight | 3, 6 |
| Past a blocking issue, with a word why | **No** / Yes | "It may build on something that isn't done." | 3 |
| Tickets at once, and the share of the online copy for them | **4 tickets, and together 40% of the day's count,** so that the phones keep their part / any other number and share, or no limit | "Your phone can then be late." | 4 |
| Free or Paid at Cloudflare | | | [Where it runs](2026-12-27-where-it-runs.md) |

# The build plan

## Global Constraints

Those of stage 2 and 9e hold, with these additions:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists. "No end" and "No limit" are `None`.
- **Nothing goes live before Task 13.** Until then a test build speaks to `127.0.0.1` only. The stand-ins are `wrangler dev --local` and a container on this Mac or in CI.
- **Its own review and its own yes.** A change to `online/`, to sealing or to `CloudOp` after that needs Tasks 2 and 12 again for the change.
- **The ticket and the door key are keys.** Not in the database (only its hash), a log, a commit, an error message or a picture. `scripts/check-private.sh` refuses `nlt1.` followed by letters: Task 3 builds that, before there is a first ticket.
- **`CloudOp` is a type.** What isn't in it can't be asked for. The Mac goes by it, never by what `non` in the container thinks it may do.
- **Rules live in the core, once.** The cloud is another way to bring a call, not another set of rules.
- **On the Mac nothing changes:** the `non` for the Mac has no way to the internet built in. The Linux one is made with a feature of its own, `away`.
- **No container of a company is used in a test.** The two short tries of Task 1 and the first days of Task 13 are the owner's, on the owner's own plan.
- Packages: those of stage 2 on this side. For `non` on Linux `ureq` with TLS. Its usual list of trusted certificates has a license that `deny.toml` doesn't allow, so it takes those of the container. The way is chosen in Task 1.

## Review Focus

1. **Text from the cloud makes an agent on the Mac do something.** Pinned in Tasks 6 and 12.
2. **A stolen ticket reaches one thing more than it should.** Pinned in Tasks 3 and 12.
3. **A claim is made that its agent never hears of,** or two containers share one stay. Pinned in Tasks 5 and 7.
4. **An ended ticket comes back** with an old backup, or by a hello that was on its way. Pinned in Task 7.
5. **The boxes for cloud agents take room or allowance from the phones.** The owner's phone goes first. Pinned in Task 4.

## File Structure

```
docs/security/cloud-agents.md      the threat model (Task 2) and what the attack found (Task 12)
docs/notes/                        cloud-trial.md, stage-10-results.md
crates/wire/src/cloud.rs           the ticket, CloudOp, what goes back
crates/core/src/                   tickets.rs stays.rs from_the_cloud.rs
crates/core/src/migrations/        the next free number: cloud.sql
crates/server/src/cloud/           hello.rs calls.rs setup.rs (the text to paste)
crates/seal/                       sealing and order of stage 2, moved out of the server so that `non` can use them
crates/non/src/away/               ticket.rs stay.rs carry.rs, only with the feature `away`
online/src/                        boxes.ts, worker.ts: kinds of boxes, and a request that waits
web/src/screens/cloud/             the page on the Mac; web/src/phone/screens/: the yes on the phone
```

## What can run side by side

```
1 read and try ─ 2 threat model ─┬─ 3 tickets and what they allow ─┬─ 7 the Mac's side ─┬─ 9 screens ─┐
                                 ├─ 4 online: boxes that wait ─────┤                    │             ├─ 11 prove ─ 12 attack ─ 13 the yes
                                 ├─ 5 `non` away from the Mac ─────┴─ 8 hooks and setup ┘             │
                                 └─ 6 text from the cloud ───────────────────────────── 10 the phone ─┘
```

It waits for: stage 2, live and in use for some weeks; 9e's Task 2 (reach); stage 3 (pull requests). "Undo what it did since" comes with stage 5; without it, changes are taken back one by one. If 9f's part two came first, the kinds of boxes are there already.

---

### Task 1: Read, and two short tries
**Files:** Create: `docs/notes/cloud-trial.md`. Modify: this plan

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it: `seal.rs`, `order.rs`, `post.rs`, `PhoneOp`, `boxes.ts`, `Reach`, and how `non` finds its server (`client.rs`).
- [ ] **Step 2: On this Mac and in CI,** without internet:

| Question | If not |
|---|---|
| Does `non` build and pass its tests on Linux? CI never does: its jobs that build Rust all run on macOS | Repair it first, in a pull request of its own |
| Can it be one file that runs on any Linux of these companies (musl), with TLS that trusts the container's own certificates and goes through a proxy named in `HTTPS_PROXY`? (`ureq` reads that only when asked: `Proxy::try_from_env`) | Two files, one for each company |
| How long may the online copy hold a request that waits, on the free plan, and what does it cost? | Ask every 3 seconds, and correct the table |

- [ ] **Step 3 (owner): yes or no to two tries in the cloud,** half an hour each, on the owner's plan, with an empty box, made-up words and no board. One in Claude's cloud, one in Codex's:

| Question | If not |
|---|---|
| Does a file from our address arrive, and does `non` reach it with only that address allowed? | Name what has to be allowed too |
| Do the hooks in a repository's `.claude/settings.json` run? By Claude's page they do if the session has exactly one repository | Without hooks: the limit is 2 hours |
| Is `boot_id` another one after a pause, and in two containers from one saved disk? | A random number in memory-backed storage (`/dev/shm`) |
| Does the door key work as a network secret, in both? Claude adds a header to requests; Codex gives programs a placeholder and puts the real value in on the way out, for `https` on port 443 | All in one variable for that company, with the sentence on the page |
| What does the agent see of the variable? Does it show up in what is shared or logged? | A sentence on the page |

- [ ] **Step 4: Write down what happened,** also for programs nobody tried: those aren't named in the window. **Commit:** `git commit -m "docs: record what the cloud trials showed"`

### Task 2: The threat model
**Files:** Create: `docs/security/cloud-agents.md`

- [ ] **Step 1: Write it before any code:** the table "The attacks first", each line with what they want, what stops them, what stays possible and the test that shows it. Add: an agent in the cloud and one on the Mac that were both talked into working together; a repository whose instructions name our own command; a ticket in a picture of the screen; a settings page that others in the company can open; what a company keeps of a container after it is gone. End with what is left over, in plain sentences for the owner. They go word for word into Task 13.
- [ ] **Step 2:** An agent of another model family reads only this file and the short design, and names what is missing. Each point is answered in the file. **Commit:** `git commit -m "docs: write down who could attack a cloud agent's way in and how"`

### Task 3: Core: tickets, stays, and what they allow
**Files:** Create: `crates/core/src/{tickets,stays}.rs`, `crates/wire/src/cloud.rs`, `cloud.sql`. Modify: `events.rs` (`Ctx.stay: Option<i64>`, `events.stay_id`), `claims.rs`, `doors.rs` (9f), `scripts/check-private.sh` (it knows only the owner's words today: a line that has a ticket's shape is refused too, with or without that list, and what it found is never printed). Test: `crates/core/tests/{tickets,stays}.rs`, `scripts/test-guards.sh` (a ticket in a file, in a commit and in a commit's message; `nlt1.` alone, as in this plan, is let through). **Interfaces, produces:** tables `tickets(id, crew_id, name, mailbox UNIQUE, hash UNIQUE, teams, made_at, ends_at, at_once, yes_at, ended_at)`, `stays(id, ticket_id, session_id, mailbox UNIQUE, public_key, program, began_at, last_heard, mail_n, series, ended_at, why)`, `cloud_use(ticket_id, day, what, times, PRIMARY KEY)`, `cloud_answers(stay_id, request_id, answer, PRIMARY KEY)`.
```rust
pub enum CloudOp { Whoami, SignOn { .. }, SignOff, Heard, Next { .. }, List(ListFilter), Areas { .. }, Mine, View { .. }, Comments { .. }, File { .. },
  Search { .. }, Brief { .. }, Claim { issues: Vec<String> }, Unclaim { .. }, Comment { .. }, Handoff { .. }, Attach { .. }, Prove { .. },
  Ask(NewAsk), Stuck { .. }, Create { .. }, Edit(Vec<Edit>), Relate { .. }, Unrelate { .. }, Resolve { .. }, Done { .. }, Suggest { .. } }
// Not in it: AskAnswered, everything of the owner's and the window's. In it, and refused at first by the ticket's settings: Check, Learn (else it becomes Suggest), `--anyway` past a blocking issue
impl CloudOp { pub fn waits(&self) -> bool }                          // may it be done later, without an answer?
pub struct CloudCall { pub request_id: Uuid, pub wanted_until: Option<Ms>, pub got: u64, pub op: CloudOp }
Store::hello(&self, ticket: i64, noted: &[Hash], key: &PublicKey, program: &str) -> Result<Hello, CoreError>;     // NeedsYes, Come(stay), Full, Ended
Store::cloud(&self, stay: i64, head: &Head, call: &CloudCall) -> Result<CloudAnswer, CoreError>;
```
- [ ] **Step 1: Write the failing tests:**
```rust
a_cloud_agent_can_do_what_is_on_its_list_and_nothing_else()     // each `CloudOp` once, and each `Op` that has none
it_gets_no_word_of_another_team()                               // the test of 9e's Task 2, with a stay
no_folder_account_or_name_of_somebody_on_shift_is_in_an_answer()
one_issue_two_agents_one_claim()                                // cloud against Mac, 1,000 times
the_first_stay_waits_for_a_yes_and_a_no_ends_the_ticket()       the_third_stay_at_once_is_refused()       // two is the number at first
the_days_measure_stops_it_and_says_until_when()                 // each number as it was set, and "No limit"; changes, new issues, files, claims; looking has one too (3,000)
an_ended_ticket_ends_its_stays_and_gives_back_their_claims()    // each with a handoff written from the log
an_ended_ticket_stays_ended_after_an_old_backup()               // `noted`, the hashes in the Keychain
a_call_and_its_effect_are_one_change()                          // 200 hard stops
the_same_call_twice_is_done_once_and_answered_twice()           a_call_that_is_no_longer_wanted_isnt_done()
no_clock_runs_while_the_mac_sleeps_for_cloud_agents_either()
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 13 passed. **Commit:** `git commit -m "core: tickets for agents in the cloud, and what they allow"`

### Task 4: The online copy: kinds of boxes, and a request that waits
**Files:** Modify: `online/src/{boxes,worker}.ts`, `online/wrangler.jsonc`. Test: `online/test/{boxes,waiting}.test.ts`. **Interfaces, produces:** a column `boxes.kind` (`phone`, `person`, `ticket`, `stay`); how many of each may be open: 3, 10, 4, 4; `GET /v1/box/{box}/after/{series}/{n}?wait=20`; the file `/non-linux-x64` (and `-arm64`), which is static and doesn't count.

- [ ] **Step 1: Write the failing tests:** a waiting request ends the moment something is there, or after 20 seconds with "nothing"; if the Mac hasn't looked for more than 20 seconds it ends at once and says so, and a Mac that was only quiet for 15 counts as there; 8 waiting ones don't delay a phone; a ticket's box takes a hello and nothing else, of 4 KB at most, and gives only the answer to it; a stay's box is gone a day after it was closed; the fifth ticket is refused as it is at first, with the number and where to set it, and phones still pair; cloud boxes together may use 40% of the day's count, then they are told "used up", and phones go on; nothing that this program stores or answers tells a claim from a comment; everything that stage 2 tests still holds, unchanged.
- [ ] **Step 2: Run, implement, run.** Still under 400 lines, still no rule of ours in it. **Commit:** `git commit -m "online: boxes for cloud agents, and requests that wait"`

### Task 5: `non` away from the Mac
**Files:** Create: `crates/seal/` (moved, not copied), `crates/non/src/away/{ticket,stay,carry}.rs`. Modify: `client.rs`, `words.rs`, `identity.rs`, `.github/workflows/ci.yml` (a job on Linux). Test: `crates/non/tests/away_from_the_mac.rs` against `wrangler dev --local` and a real server on a test folder. **Interfaces, consumes:** `seal`, `open`, `seal_hello`, `Order::judge` (stage 2, Task 5). **Produces:** `trait Carry { fn call(&self, op: Op) -> Result<Reply, ClientError> }` with `Here` (as today) and `Away`.

- [ ] **Step 1: Write the failing tests:**
```rust
the_same_command_gives_the_same_words_and_exit_code_here_and_away()    // every command of the help text, both ways
no_ticket_and_no_server_says_what_it_says_today()        a_server_on_this_computer_goes_before_a_ticket()
a_claim_without_an_answer_exits_1_with_the_known_sentence()    a_comment_without_an_answer_is_kept_and_exits_0()
while_the_mac_sleeps_no_command_takes_longer_than_5_seconds()   // each `CloudOp`, measured; with the Mac there, 25 at most
ten_commands_at_the_same_moment_each_get_their_own_number()     // a lock, and none waits over a second
a_disk_that_was_set_back_makes_a_new_stay()              a_copied_disk_makes_two_stays_and_never_one()
the_ticket_is_in_no_output_error_file_or_started_program()      // also with `--json`, and in a crash
a_ticket_without_its_door_key_opens_nothing()                   // and `non` says which half is missing
files_for_a_stay_can_be_read_by_this_user_only()         the_proxy_and_certificates_of_the_container_are_used()
the_non_for_the_mac_has_no_way_to_the_internet()         // looks into the built program
```
- [ ] **Step 2: Run them, implement, run again.** Expected: 14 passed, on Linux and on the Mac. `run`, `pr`, `start`, `mcp --as` and `check` say in one sentence that they aren't for the cloud. `non mcp` works there as here. **Commit:** `git commit -m "non: reach Nonlinear from a computer in the cloud"`

### Task 6: What comes from the cloud is marked
**Files:** Create: `crates/core/src/from_the_cloud.rs`. Modify: `views.rs`, `brief_parts.rs`, `brain.rs` (`brain.waits`), `asks.rs`, `files.rs`, `crates/server/src/downloaded.rs`, `crates/non/src/show.rs`. Test: `crates/core/tests/from_the_cloud.rs`. **Interfaces, produces:** `outside` holds for what was written in a stay, with the reason `FromTheCloud`; `WindowOp::Suggestions`, `Op::TakeSuggestion { id }` for local crew.

- [ ] **Step 1: Write the failing tests:** title, text, comment, handoff, question, proof, branch, file name and suggestion of a cloud agent are marked in every place where an agent on the Mac reads them (`view`, `comments`, `brief`, `search`, `next`, the line at the end of a reply); the owner sees the small cloud; a suggestion is in no brief before its yes, and says afterwards who gave it; a local agent can say yes to it, one in the cloud can't; a change by the owner to such a text takes the mark away only from what the owner wrote; a file from there has the Mac's download mark when it is opened or saved; an issue filed in the cloud isn't offered by `non next` on the Mac before the owner or a local agent has looked, if the team wants that (usual: yes).
- [ ] **Step 2: Run, implement, run.** A file that was made in the cloud comes home first, marked, and goes from there to the project's place, if it has one ([Where work is saved](2026-12-27-where-work-is-saved.md)). An agent in the cloud never gets a key to a place. **Commit:** `git commit -m "core, non: mark what agents in the cloud write"`

### Task 7: The Mac's side
**Files:** Create: `crates/server/src/cloud/{hello,calls}.rs`. Modify: `crates/server/src/phone/{post,safe}.rs`, `crates/wire/src/window.rs`. Test: `crates/server/tests/cloud.rs`, with the online copy of stage 2 that can be told to lie. **Interfaces, produces:** `WindowOp::{CloudAgents, MakeTicket(NewTicket), YesThatsMyAgent, NoItIsnt, EndTicket, EndStay}`; `post::pace` takes the stays along: 5 seconds while one was heard of in the last 15 minutes.

- [ ] **Step 1: Write the failing tests:** a hello with a wrong secret, an ended ticket or a second time the same: no answer, and it is counted; the yes comes from the Mac or a phone, and until then nothing but "wait" goes out; ended in the middle of a call: the call isn't done; after an old backup an ended ticket stays ended and a stay comes in anew; two that use one counter end both and tell the owner; a claim that was wanted until 10:00 isn't made at 10:01, and the agent's next call says so; calls that can wait are done in order after two days of sleep, and what the agent no longer may (its claim ended) becomes a comment or is said to it; 2,000 random lies of the online copy: nothing done twice, nothing lost without a word; 20 cloud calls at once don't make the window wait; the pace goes back when all is quiet; the day of the table, simulated, gives its numbers.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server: take calls from agents in the cloud"`

### Task 8: Hooks, and the text to paste
**Files:** Create: `crates/server/src/cloud/setup.rs`, `docs/cloud/README.md`. Modify: `crates/non/src/hook.rs`. Test: `crates/non/tests/hook_away.rs`, `crates/server/tests/setup.rs`. **Interfaces, produces:** `fn setup(ticket: &Ticket, program: CloudProgram, non: &Fingerprint) -> Setup { allow: Vec<String>, variables: Vec<(String, String)>, network_secret: Option<(String, String)>, script: String, repository: Option<String> }`, pure.

- [ ] **Step 1: Write the failing tests:** a hook in the cloud is done within 2 seconds and exits 0, whatever the network does; at most one sign in 5 minutes, and the newest takes the place of one that wasn't sent; starting, stopping and the end of a session do what they do on the Mac, as far as they can without an answer; what waits for the agent comes with its next answered call; the script stops with a sentence if the file's fingerprint is another one, and never goes on without it; it runs twice without harm; the ticket is in the variables and never in the script, because scripts are saved with the disk; the hooks for a repository are shown and never put there by us, since everybody who opens that repository would have them; each program's text names only what Task 1 saw working.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server, non: set up an agent in the cloud with one text"`

### Task 9: The page on the Mac
*(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): Cloud agents tickets and stays sit as a section on `Crew and accounts > Who is there`, keeping Crew and accounts at nine pages in the grouped left list.)*
**The walk `cloud-agent`,** in the form of [stage 2](2026-12-26-stage-2-the-phone.md)'s Task 10b, chapter `Agents`. `Connection` gets `CloudAgent`. The page has no other steps than these.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| First: one of the ways out has to work (`first` as in the phone's walk) | Its last step, again | |
| 1. Which agent, which one team, for how long | The choice. No team is set | |
| 2. Paste the variables and the text at the company, for the program that you use | You say so | That company has no place for a secret of the network. The page says so, with the other way and its sentence |
| 3. Put our address on the list that an agent may reach there | You say so | It was put there without the first part of its name. The page has the whole line to copy |
| 4. Start the agent there. "Is that your agent?" with the same digits | Its first message has come, and the press here | Nothing comes: the address isn't on the list, or the text wasn't run. Its last line there says which |
| 5. Nothing to do: it looks at one issue | It got an answer | The Mac was asleep. It goes on when it wakes |

**Taking it away** ("End it") ends the ticket and its stays at once and names the issues that come back. The variables at the company stay until they are removed there, with the button to that page.

**Files:** Create: `web/src/screens/cloud/`. Modify: `web/src/screens/{crew,inbox,issue,security}/`. Test: `web/tests/cloud.spec.ts`

- [ ] **Step 1: Draw first,** light and dark, and get the owner's yes: no ticket yet, with what it is for; a new one (which agent, which team, how long, with the sentence about a stranger's hands); the text to paste, shown once, step by step for each program; "Is that your agent?" with the digits; one ticket with its stays and what they did today; the day's measure reached; ended.
- [ ] **Step 2: Write the failing tests, run, implement as drawn, run:** no team is chosen beforehand; the ticket is gone from the page after leaving it; "End it" works at once and says which issues come back; the line in the inbox for each new stay; suggestions with yes and no; the switch "No cloud agents" ends all; nothing here can be reached by an agent, an app or the cloud. **Commit:** `git commit -m "web: add the page for cloud agents"`

### Task 10: The phone
**Files:** Modify: `crates/wire/src/phone.rs` (`PhoneOp::{YesThatsMyAgent, EndTicket}`), `web/src/phone/screens/crew/`, `push.rs`. Test: `web/tests/phone/cloud.spec.ts`

- [ ] **Step 1: Write the failing tests:** the yes with its digits, and "No, end it"; ending a ticket from the phone; the notice "An agent in the cloud wants to come in" without its name's team or issue; making a ticket isn't possible there.
- [ ] **Step 2: Run, implement, run.** Letting in or ending is new for the phone, so stage 2's Tasks 2 and 14 are done again for these two. **Commit:** `git commit -m "web, wire: say yes to a cloud agent from the phone"`

### Task 11: Prove it with stand-ins
**Files:** Create: `docs/notes/stage-10-results.md`, `crates/non/tests/cloud_day.rs`

- [ ] **Step 1:** The seven points of "It works when", 20 times each, in Linux containers, with the online copy, the Mac's program and the containers killed, paused and set back at random moments. Print the slowest answer.
- [ ] **Step 2: A long day,** simulated: four cloud agents, two phones, two sleeps of the Mac. The stand-in's count stands beside the table above.
- [ ] **Step 3:** The marker word is searched for in the online copy's files, its traffic and all logs. **Commit:** `git commit -m "docs: record what stage 10 proved without the internet"`

### Task 12: The attack
**Files:** Modify: `docs/security/cloud-agents.md`. Create: a failing test for each finding

- [ ] **Step 1: A fresh agent,** who built nothing here, gets the code, a running local set with made-up data, **and a valid ticket with its door key.** The job, in this order: make an agent on the Mac do something; read a word of another team; do something that isn't in `CloudOp`; stay in after the end; have a claim made that nobody knows of; keep the owner's phone from working; learn more from the online copy than the design admits. Attacks that run, not opinions. Only against the copies on this Mac, never against Cloudflare, Anthropic or OpenAI.
- [ ] **Step 2: The same from an agent of another model family,** without the first one's findings.
- [ ] **Step 3:** Each finding gets a failing test, then its repair, then the same attack again. What isn't repaired goes into "what is left over", with the reason. **Commit:** `git commit -m "docs, core, server, non, online: repair what the attack on the cloud's way in found"`

### Task 13: The owner's yes, and going live
- [ ] **Step 1: One page for the owner:** what opens, what the attack found and what was done, what is left over, how to end it. No sentence that needs technical knowledge.
- [ ] **Step 2 (owner): Say yes, in your own words, to this page.** The yes to the phone, an agent's word, an older yes and silence don't count. Without it the stage ends here, and what was built stays switched off.
- [ ] **Step 3 (owner, in Terminal, an agent reads along):** Put up the new version of the online copy, as in stage 2's Task 15, Step 4, with the two files of `non`. Look from outside again: no answer without a key, the same headers, no logs, the files byte for byte.
- [ ] **Step 4 (owner): First with a test copy** and made-up work: a ticket, one container, a claim, a question, the Mac put to sleep and woken, the end. Then the same from Codex if it is used.
- [ ] **Step 5: One week with one real team.** Compare Cloudflare's numbers with the table. Then look at every line of the inbox that says "came in", and ask the owner whether each was theirs.
- [ ] **The guide:** each screen of this plan brought its article when it was built. Now a helper who hasn't seen the code does what each one says, in the test copy, and another reads them for words that a newcomer doesn't know. Each stop is mended, in the article or on the screen, and `scripts/guide-old.sh --strict` finds nothing ([the guide](2026-12-29-the-guide.md), "The rule for every later plan"). For a plan in parts, this is done at the end of each part.
- [ ] **Step 6: Write the results.** `docs/linear-parity.md`, the design's part 1.6 (point 4) and `AGENTS.md` say what is true now. **Commit:** `git commit -m "docs: record the first weeks with agents in the cloud"`

## What this plan leaves for later

An open line in place of asking every 5 seconds (stage 6 brings it for the chat; the same line would answer a claim in a second). Starting a cloud agent on the owner's plan from Nonlinear; on an API key it is part B of [the plan for keys](2026-12-27-api-keys-and-cloud-agents.md). Giving such a run a ticket too, or tools that the Mac answers over the line that it opened itself: only after this plan's threat model has looked at it. Telling the owner when a ticket is used from a network it never came from: the online copy knows that, and today it says nothing about it. Agents of other people. Other companies' clouds, each with its own try as in Task 1.

## Read for this plan, on 2026-12-26

- **Claude Code in the cloud:** `code.claude.com/docs/en/claude-code-on-the-web`, `/cloud-environments` (three levels of network access and own addresses, also with only one allowed; variables that everybody who uses the environment can read; network secrets added outside the container; the setup script runs before the variables are there, and its disk is saved and used again; a container pauses after some minutes and can be taken away; `gh pr` and GraphQL are refused), `/settings`, part "Settings in cloud sessions" (a repository's hooks are read if the session has exactly one repository).
- **Codex in the cloud:** `learn.chatgpt.com/docs/cloud` and `/docs/environments/cloud-environments` (variables go to every program; a network secret is a placeholder inside and is filled in on the way out; a list of further addresses; a prepared disk is published and every new task starts from it). Its page says nothing on hooks. The older kind, which its pages call "Legacy", took secrets away before the agent began. A guide that says so means that one.
- **Cloudflare:** Workers limits (waiting isn't computing; no fixed end for a request; a static file up to 25 MiB); WebSockets in Durable Objects (sleeping lines cost nothing), for later.
- **Linear:** its cloud coding agent; Workbench (local agents on the owner's plan); how outside agents take part (`linear.app/developers/agents` and `/agent-interaction`: they are told by a webhook, answer within 10 seconds, and can't have an administrator's rights).
- **Not read or tried:** Google's agents in the cloud; what companies keep of a container; how `boot_id` behaves there; Cloudflare's own word on how long a Durable Object may hold a request on the free plan.
