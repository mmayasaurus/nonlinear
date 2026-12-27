# Stage 9f: people and security. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner sees on one page everybody and everything that can get in, and in a log what they did. If the owner ever wants to share the board with other people, each of them gets in with a key of their own, sees only what they may see, and can sign in with their company's account.

**Architecture:** Three parts that can each be the last. *Part one* is for everybody, also for one person alone, and stays on the Mac. *Part two* adds people. They come through the online copy of stage 2, as phones do, and the Mac decides what each one sees and does. *Part three* lets a company's own sign-in say who somebody is. The Mac asks that service itself, so no new door opens.

**Tech Stack:** as in 1b and 2. For part three `openidconnect` (Rust) for the open standard OpenID Connect.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.4 to 2.9 and 2.13 (stage 9f). Which features: the rows marked 9f in `docs/linear-parity.md`. It builds on `2026-12-26-stage-2-the-phone.md` (sealed bundles, pairing, mail) and on Task 2 of `2026-12-26-stage-9e-connections.md` (reach: who sees which teams).

**In plain words, for the owner:** you are one person, so most of this stage is not for you today. **What you need of it is the log, with one page that shows every key and every way in, and a button beside each to close it.** That is part one, and it is small. The rest is for the day when you let somebody else onto your board, or when a group runs a copy of its own. It is planned here so that nothing built before has to be torn down for it. It isn't built until you say so.

# The short design

## Who needs what

| | One person alone | One person who lets somebody in | A group with a company's sign-in |
|---|---|---|---|
| The log, and the page "Who can get in" | **Yes** | Yes | Yes |
| Putting a finished team away ("retire") | Handy | Handy | Yes |
| People, roles, guests, private teams, invitations | No | **Yes** | Yes |
| Sub-teams, team owners | No | Rarely | Yes |
| Company sign-in, accounts that come and go by themselves | No | No | **Yes** |
| Limits by internet address, claiming a domain | No | No | Rarely, see "What it won't do" |

Somebody who runs a copy of their own, alone, is in the first column too.

## What you get

**Part one.** *Who can get in:* the window, each agent's key, each program with a key (9e), each phone (2), each cloud agent (10), each service that Nonlinear itself speaks to (9e), with what it may do, when it was last here, and "Close". One button closes all but the window. *The log:* who changed a setting, a key, a right or a way in, when, and what it was before; also how often somebody was turned away. With filters, and saved as a file. Changes to issues have their history already and are one filter away. *Retire a team:* it can be read but not changed, and is out of the way.

**Part two.** *People* with a name, a picture and a role. *Invite:* a picture to scan, or a text to send. *Teams* that only their people see. *Guests* who see only the teams they were asked into. *One issue shared* with somebody who doesn't see its team. *Suspend:* out at once, everything they wrote stays.

**Part three.** *Sign in with the company's account.* Who is new there comes in by themselves with the role you chose. Who is taken out there is out here within an hour. Groups there can be teams here.

**It works when:**
1. Part one: each way in that a test can think of is on the page, and closed with one press; what used that way before gets nothing from then on.
2. Part one: a line in the history that was changed behind Nonlinear's back is noticed at the next look.
3. Part two: a guest's phone never holds a word of a team that isn't theirs. A marker word in every text, name and file of the other teams is searched for on the phone, not only on the screen.
4. Part two: suspended in the office, with the Mac on: out within 20 seconds. With the Mac asleep: out as soon as it wakes, and nothing they did in between counts.
5. Part three: an account that is switched off at the company is out within an hour while the Mac is awake.
6. Five people besides the owner, each working for 8 hours, use less than half of the free allowance.

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| A program on this Mac | Change the history in the database's file, so that the log lies. The triggers in `0001_init.sql` stop our code, not somebody who opens the file | A **seal** each hour: a hash over all lines since the last seal, and over that seal. The newest one is kept in the Keychain, in each backup and, with stage 2, on the phone. If they don't fit, the owner is told from when on | It is noticed, not prevented. What happened since the last seal could be changed unseen. Without a phone, a program that also changes the Keychain and the backups could hide it |
| Somebody with the invitation | Get in instead of the right person | It works once, for a day. Both sides see the same six digits, and the owner compares them by voice and says yes. Before that yes nothing is sent | The owner says yes without comparing |
| A member | See a private team | The Mac makes each person's bundle, and only from what they see (9e, Task 2). What isn't in the bundle can't be found on the phone. A refused "likely duplicate" doesn't name one | Knows that a team exists if somebody writes its name into an issue they see |
| A member | Do what their role doesn't allow, with a changed app | The Mac checks every piece of mail against one table of roles. The app only hides buttons | Nothing known |
| A guest or member | **Give the owner's agents orders.** Agents run with the owner's rights on the owner's Mac, so a comment "please run this" could reach further than any role | What anybody but the owner writes is outside text for agents, marked with who wrote it. It can't answer an agent's question as the owner, accept proof, or change how a project works | An agent that follows it anyway. So this is question 3 |
| Somebody who has left | Keep reading what is on their phone | The sealed "cancelled" of stage 2 clears it when it comes. Their key opens nothing new from the press on | What was on the phone until it reads that message, and what they wrote down |
| Somebody who leaves | Take back what they gave: "delete all my issues" | People can't empty the trash. Everything they moved there can be put back | Nothing known |
| An admin | Make themselves the owner, open a way in, turn off the log | The owner is whoever has the Mac. There is no other way to be the owner, and no role may touch keys of agents, connections, phones of others, backups, folders or the log | An admin can invite people. Each invitation needs the owner's yes, unless the owner has switched that off |
| The company that runs the sign-in | Say that somebody is somebody else | Nothing can: whoever trusts it for signing in trusts it for that. So it can only give the roles the owner allowed for it, never admin at first | It can let itself in as a member |
| Somebody with a stolen sign-in answer | Use it on their own phone | The answer is tied to the one key of the one phone that asked (the *nonce* is the hash of that phone's public key). It is for our name only, a few minutes old, used once | Nothing known |
| A stranger | Sign in with an account of the same kind (any Google account, say) | Only the addresses, domains or groups that the owner named. Nobody is let in for having *an* account | A mistake in that list. The page shows who would be let in |
| Cloudflare | Learn who works here | It sees one more box for each person, not a name. The page that a sign-in comes back to lies at the online copy's address, so the code is asked for behind the `#`, which browsers don't send. Where a service can't do that, Cloudflare sees a code that is worthless without its second half (PKCE), and only the person's app has that | How many people there are, and when each is there |

## How it works

1. **The owner stays what it is.** Whoever has the Mac and its window is the owner. There is exactly one. Everybody else is a *person* with a key pair of their own on their own phone or computer, exactly like a paired phone. So the promise of stage 2 holds: the online copy knows no rules and can't read a word.
2. **Roles.** Few, and checked in one place, `may_person` in the core:

| | Admin | Member | Guest |
|---|---|---|---|
| See teams that aren't private | Yes | Yes | Only those they were asked into |
| Create, change, comment, attach, hand out work | Yes | Yes | In those teams |
| Move an issue to the trash and back | Yes | Yes | Their own |
| End an agent's claim | Yes | If they own the team | No |
| Settings, labels, statuses of a team | Yes | If they own the team, or the team lets everybody | No |
| Invite people, change roles up to member, suspend | Yes, with the owner's yes for each new person | No | No |
| Answer an agent's question | If the owner passed it to them | The same | No |
| Accept work that needs "the owner" | No | No | No |
| Keys, connections, backups, folders, crew, the log, the trash | No | No | No |

   A *team owner* is a member who also looks after that team. Agents stay crew and never become people.
3. **Private teams.** Whoever isn't in it doesn't see that it is there. The owner sees all teams, always, because the database is on their Mac, and the page says so to everybody in a private team. A file is judged by the issue it belongs to. (Linear says of its own that a direct link to a file works for everybody in the workspace. From 9e's Task 2 on, a hash alone opens nothing here.) A project here belongs to one team, so it is private with it.
4. **Sub-teams.** A team can stand under another, one level deep. Statuses and labels can be taken from the one above. Who is in the lower one of a private team must be in the upper one, except guests. More levels exist in Linear for its largest customers only. Nothing here needs them.
5. **What was "the owner's" becomes "whose".** Inbox, follows, favorites, saved looks, drafts and quiet hours get a person. That is the real work of part two: these tables are written for one person today.
6. **Their app** is the web app of stage 2: on a phone with its screens, on a computer with those of the window, both from the copy they were sent.
7. **Company sign-in** goes by OpenID Connect, which Google, Microsoft, Okta and free programs such as Keycloak speak. The person's app opens the company's page. What comes back is a short-lived code. The app seals it and sends it to the Mac. **The Mac** exchanges it for the answer, straight with the company's service, and checks who signed it, for whom, when, and for which phone. So a client secret, where one is needed, stays in the Mac's Keychain.
8. **Accounts that come and go by themselves.** *Come:* whoever the owner's list lets in gets an account at their first sign-in. *Go:* the Mac asks the company's service every hour whether the sign-in still holds (it renews it). A clear no suspends at once. No answer for three days suspends too, and tells the owner after the first. *Groups:* if the answer names groups, the owner can tie a group to a team.

## Choices

**How other people reach the board**

| Way | For | Against | |
|---|---|---|---|
| **The online copy of stage 2,** a box for each device *(my pick)* | Free, no new door, nobody in between can read. Built and attacked by then | The Mac has to be awake for changes to arrive. Five people at most, see below | **Yes** |
| Nonlinear on a server of the group's own | Always awake, any number of people | Somebody has to run, protect and pay for a server. The server can read everything. All rules about "this Mac only" would have to be thought again | Not planned. A group that needs it needs more than this program |
| Everybody has the whole board and the copies are merged | Works without anybody's Mac | Two agents could claim the same issue, which is the first thing Nonlinear is for | No |

**How many people.** By the table of stage 2, with steps at most every 15 seconds for people who aren't the owner: 8 hours looked at and 16 not make 1,920 + 960 = 2,880 steps, each written twice: 5,760 rows a day for one person. Five people: 28,800. With the owner's two phones (17,760): **46,560 of 100,000 rows, 47%**. Requests: 5 × 1,920 + 13,440 = **23,040 of 100,000**. With eight people it would be 64%, above the mark where the Mac slows down. So the page stops at five, and says why.

**Company sign-in by SAML,** the older standard, which Linear offers. Its answers are signed XML, and mistakes in checking those have opened many programs. The library for Rust, `samael` (MIT), is at version 0.1.0 of 21 December 2026. *My pick:* no SAML of our own. A group that has only SAML puts a free program such as Keycloak in between, which turns it into OpenID Connect. The page says so.

**Accounts from outside by SCIM,** the standard by which a company's service *pushes* people into programs. It needs an address on the internet that answers at once, in readable text, with the names and mail addresses of everybody. That breaks two promises of stage 2, and with the Mac asleep nobody could answer. *My pick:* asking every hour does the part that matters, which is that somebody who has left is out. SCIM is Task 16 and has a question of its own.

## What it won't do

- **Sign in by email link.** Nonlinear sends no mail, and we know of no free way to send it that would work for everybody's copy.
- **Claim a domain.** Linear needs that because all companies share one service, and one could take another's name. A copy of one's own has nobody to share with. The list of allowed addresses does the same work.
- **Limit by internet address.** Each device has a key that can't be copied out, which says more than an address. A mistake in such a list would lock out the owner's phone on a trip.
- **Look over the owner's shoulder.** No role can. Whoever joins somebody's board should know that its owner sees all of it, and the app tells them before they join.
- **Bills, seats, plans.** There are none.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. How far is this built? | **Part one, with 9e.** Part two when there is a real second person. Part three when there is a real group with a sign-in of its own. Built without anybody who needs them, they would be tried by nobody | Part one |
| 2. The yes to let other people in (Task 13) | Asked at the end of part two, with what the attack found. It is separate from the yes for the phone, because now others hold keys | Nobody gets in |
| 3. Do your agents do what other people ask? | **No.** For them it is information, as with every text from outside. You can switch it on for one person in one team later | No |
| 4. Does each new person need your yes, also when an admin invites them? | Yes | Yes |
| 5. Accounts by SCIM? | No, unless a group can't do without it | No |

# The build plan

## Global Constraints

Those of 1b, 2 and 9e, with these additions:

- **One table of roles,** `may_person`, pure, with a line for every action. A new action doesn't compile until somebody has put it in.
- **The app of a person is never trusted.** What it shows is comfort. What counts is what the Mac puts into the bundle, and what it takes out of the mail.
- **A person alone notices nothing of parts two and three:** no "Members" in the menu, no role, no empty lists. A test compares the screens before and after.
- **Names and mail addresses of people** are only in the database and its backups. Not in the log file of the server, not in the online copy, not in a webhook without words.
- **Tests use** `person-a`, `person-b` and the team prefix `TST`.
- **The log has no switch.** Nobody can turn it off, also not the owner, because an agent could be talked into asking for that.
- New package, part three only: `openidconnect` (4.1.0 of 31 October 2026, MIT). What comes with it is looked up at Task 14. It speaks through `ureq` as set up in stage 2, not through a client of its own.

## Review Focus

1. **A word of a private team on the phone of somebody who isn't in it,** also in a count, a notice, a file, an old bundle after they were taken out. Pinned in Tasks 7 and 12.
2. **A changed app sends what its role doesn't allow.** Pinned in Task 6.
3. **Somebody is taken out while the Mac sleeps,** or an old backup is put back afterwards. Pinned in Task 9.
4. **A sign-in answer is used by another phone, for another program, or twice.** Pinned in Task 14.
5. **The owner alone sees something of all this.** Pinned in Task 8.

## File Structure

```
docs/security/people.md            the table above in full, with the test for each line (Task 5)
crates/core/src/                   doors.rs log.rs seals.rs retired.rs        part one
                                   people.rs roles.rs private.rs invites.rs whose.rs      part two
                                   sign_in.rs                                 part three
crates/core/src/migrations/        the next free numbers: log.sql, people.sql, whose.sql, sign_in.sql
crates/server/src/phone/           people.rs (each person's bundles and mail)
crates/server/src/company.rs       speaks to the company's service, and to nobody else
web/src/screens/security/          who can get in, and the log
web/src/screens/people/            people, invitations, roles, a team's people
web/person.html                    the third entry of the web project: the window's screens on the phone's carrier
```

## What can run side by side

```
part one     1 read and draw ─┬─ 2 doors and log ─ 4 the two pages
                              └─ 3 retire, and what an agent may read
             ─────────────── the owner's word: is there somebody? ───────────────
part two     5 threat model ─ 6 people and roles ─┬─ 7 private teams ─────┬─ 10 their app ──┬─ 12 prove and attack ─ 13 the yes
                                                  ├─ 8 whose ─────────────┤                 │
                                                  └─ 9 invite and suspend ┴─ 11 the screens ┘
             ─────────────── the owner's word: is there a group? ───────────────
part three   14 company sign-in ─ 15 coming and going ─ (16 SCIM) ─ 17 attack, and the yes
```

Part one waits for 1b, and for 9e's Tasks 2 and 3. Without stage 2 or 10 their lines simply aren't there. Part two waits for stage 2, in use for some weeks, because its door carries this. Its change to the online copy (more boxes) is the same one that stage 10 needs: whoever comes first makes it. Part three waits for part two.

---

# Part one: for everybody

### Task 1: Read, then draw
**Files:** Modify: this plan, `docs/mockups/*.py`

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it: `Actor`, `Ctx`, `Reach`, `KeyRing`, the table `events` and its triggers, `devices`.
- [ ] **Step 2: Draw,** light and dark: "Who can get in" with one of each kind; closing one, and closing all; the log with filters and one line opened; "The history doesn't fit its seal"; retiring a team with four open issues. Nothing of parts two and three.
- [ ] **Step 3 (owner):** Say yes to the drawings, and answer question 1. **Commit:** `git commit -m "docs: draw who can get in, and the log"`

### Task 2: Core: the doors, the log and its seals
**Files:** Create: `crates/core/src/{doors,log,seals}.rs`, `log.sql`. Modify: `crew.rs`, `prefs.rs`, `apps.rs`, `crates/server/src/{jobs,door,keyring}.rs`. Test: `crates/core/tests/{doors,log,seals}.rs`. **Interfaces, produces:** tables `refusals(hour, door, why, times, PRIMARY KEY(hour, door, why))`, `seals(up_to INTEGER PRIMARY KEY, hash BLOB, at)`, `closed_keys(hash BLOB PRIMARY KEY, at)`.
```rust
pub enum DoorKind { Window, Agent(i64), App(i64), Phone(i64), Person(i64), CloudAgent(i64), Goes(i64) }      // Goes: a service we speak to
pub struct Door { pub kind: DoorKind, pub name: String, pub may: String, pub teams: Option<Vec<String>>, pub last_heard: Option<Ms>, pub made_at: Ms, pub open: bool }
pub enum Topic { Keys, Rights, Settings, WaysIn, Backups, Imports, Exports, TurnedAway, Work }                // each `events.kind` has one: a match, no "else"
Store::doors(&self, ctx: &Ctx) -> Result<Vec<Door>, CoreError>;       Store::close(&self, ctx: &Ctx, door: &DoorKind) -> Result<(), CoreError>;
Store::log(&self, ctx: &Ctx, f: &LogFilter) -> Result<Page<LogLine>, CoreError>;
Store::seal(&self, now: Ms) -> Result<Option<Seal>, CoreError>;       Store::check_seals(&self, noted: &[Seal]) -> Result<Checked, CoreError>;
```
- [ ] **Step 1: Write the failing tests:**
```rust
every_kind_of_key_is_a_door()                        // a match over everything that `auth.rs` can call a caller
closing_works_at_once_and_after_an_old_backup()      // the closed key's hash is also in the Keychain
every_kind_of_event_has_a_topic()                    every_change_of_a_right_or_setting_is_in_the_log()
no_key_address_or_text_of_an_issue_is_in_a_line()    // "the key of agent-a was replaced", not the key
being_turned_away_is_counted_by_the_hour()           // 10,000 wrong keys: one row; over 100 in an hour tells the owner once
a_changed_line_a_missing_line_and_a_new_line_in_between_are_noticed()
a_seal_doesnt_slow_a_change_down()                   // 100,000 events, in a job, never inside somebody's change
an_old_backup_is_known_as_older_not_as_false()       a_seal_survives_an_upgrade_of_the_database()
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 10 passed. The log is a way of reading `events`. There is no second history. It is kept for good, not for 90 days as in Linear. **Commit:** `git commit -m "core, server: list every way in, and seal the history"`

### Task 3: Retire a team, and what an agent may read
**Files:** Create: `crates/core/src/retired.rs`. Modify: `log.sql` (`teams.retired_at`, `crew.reads` as `every` or `own`), `teams.rs`, `next.rs`, `access.rs`, `reach.rs`, `web/src/screens/team/`. Test: `crates/core/tests/retired.rs`, `web/tests/retired.spec.ts`

- [ ] **Step 1: Write the failing tests:** open issues are asked about first: move, cancel, or leave as they are; a live claim ends with a handoff, after a yes; afterwards nothing in it changes, whoever asks, and `non` says why in one sentence; its number still opens it, search finds it, `next` and the side bar don't have it; bringing it back restores everything as it was; its projects are read-only with it. An agent that reads only its own teams gets a word of the others from no call (the test of 9e's Task 2, with an agent); the usual stays "every team", as now.
- [ ] **Step 2: Run, implement, run.** The page says beside "reads only its own teams": this stops mix-ups, not a program that opens the database's file. **Commit:** `git commit -m "core, web: put a finished team away, and choose what an agent reads"`

### Task 4: The two pages
**Files:** Create: `web/src/screens/security/`. Test: `web/tests/security.spec.ts`

- [ ] **Step 1: Write the failing tests:** each kind of door with its words, its last sign and "Close"; the window has no such button; "Close everything but this window" names how many first, and works; the log by topic, by who and by time, 10,000 lines without a stutter; a line says what was before and what is now, in words; saving it as CSV and JSON goes through 9e's export; a broken seal shows since when, what may have caused it, and what to do; nothing here can be reached by an agent, an app or the phone.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: show who can get in and what was done"`

---

# Part two: other people. Only after the owner's word

### Task 5: The threat model
**Files:** Create: `docs/security/people.md`

- [ ] **Step 1: Write it before any code of this part:** the table "The attacks first", each line with what they want, what stops them, what stays possible, and the test that shows it. Add: a member's phone in the wrong hands; an admin who falls out with the owner; two members who help each other; text from a person that wants to be a program; somebody who joins and doesn't know what the owner sees.
- [ ] **Step 2:** An agent of another model family reads only this file and the short design, and names what is missing. Each point is answered in the file. **Commit:** `git commit -m "docs: write down who could attack a shared board and how"`

### Task 6: Core: people and roles
**Files:** Create: `crates/core/src/{people,roles}.rs`, `people.sql`. Modify: `events.rs` (`Actor::Person(i64)`, written `person:<id>`), `crates/wire/src/phone.rs`, `issue_owners` in its table, `asks.rs`. `people.rs` is there today with another meaning ("the owner and the crew as an edit names them"): it becomes `named.rs` first. Test: `crates/core/tests/{people,roles}.rs`. **Interfaces, produces:** tables `persons(id, name, name_key UNIQUE, picture, role, made_at, suspended_at, agents_listen)`, `team_people(team_id, person_id, owns, PRIMARY KEY)`; `issue_owners` with `person_id`; `asks.to_person`, `asks.answered_by`.
```rust
pub enum Role { Admin, Member, Guest }
pub struct Standing { pub role: Role, pub suspended: bool, pub in_team: bool, pub owns_team: bool, pub made_it: bool, pub shared_with: bool,
                      pub passed_to_them: bool }                         // the question that is answered here was passed to this person
pub fn may_person(standing: &Standing, op: &PhoneOp) -> Result<(), NotAllowed>;         // pure; `suspended` is looked at first, then one line for every `PhoneOp`
Store::reach_of_person(&self, person: i64) -> Result<Reach, CoreError>;
// `PhoneOp` (stage 2) gets what only people need: TeamSettings, SetTeamPeople, Share, Unshare, Invite, SetRole, Suspend.
// From the owner's own phone they stay refused, as stage 2 decided.
```
- [ ] **Step 1: Write the failing tests:** the whole table of roles as a test, each action by each standing (a new `PhoneOp` doesn't compile until it has its line); nobody but the owner accepts what needs "the owner", also not when it was passed to them; a question that was passed to somebody is answered as "person-a, for the owner", and the agent reads who it was; a person can't take an agent's name or the other way round; renaming changes no history; the last admin can go, because the owner is always there; suspended means nothing at all, for every role and every action, also for what was passed to them or shared with them before, and all they wrote stays under their name; a question that wasn't passed to them can't be answered by a member or an admin; what a person writes is outside text for agents, unless `agents_listen` is on for that person and team; a database from before has exactly one owner and no people.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core: add people and what each role may do"`

### Task 7: Core: private teams, sub-teams, one shared issue
**Files:** Create: `crates/core/src/private.rs`. Modify: `people.sql` (`teams.private`, `teams.above`, `teams.joining`, `teams.who_may`; table `issue_shares(issue_id, person_id, by, at, ended_at)`), `reach.rs`, `phone_copy.rs`. Test: `crates/core/tests/private.rs`, `crates/core/tests/person_copy.rs`. **Interfaces, produces:** `Store::person_whole(&self, device: i64, max: usize)`, `Store::person_step(&self, device: i64, since: i64)`: those of stage 2, made with a reach.

- [ ] **Step 1: Write the failing tests:**
```rust
a_bundle_has_no_word_of_what_its_person_doesnt_see()     // marker words everywhere, 300 random changes of teams, roles and shares
a_whole_and_its_steps_give_the_same_for_every_role()     // proptest, as in stage 2, for each role
out_of_a_team_takes_its_words_off_the_phone_at_the_next_step()
a_team_that_becomes_private_takes_those_outside_off_its_issues()      // and the page says whom, before the yes
an_event_a_notice_and_a_count_say_nothing_of_a_private_team()
a_shared_issue_brings_its_sub_issues_and_not_its_project()
a_guest_in_a_lower_team_sees_nothing_of_the_upper_one()  a_lower_team_takes_statuses_and_labels_and_can_leave_again()
a_file_is_judged_by_its_issue_whoever_knows_its_hash()
```
- [ ] **Step 2: Run, implement, run.** Expected: 9 passed. **Commit:** `git commit -m "core: teams that only their people see"`

### Task 8: Core and web: whose is it
**Files:** Create: `crates/core/src/whose.rs`, `whose.sql`. Modify: `inbox.rs`, `follow.rs`, `away.rs`, `quiet.rs`, `prefs.rs`, saved looks, favorites and drafts of stage 4. Test: `crates/core/tests/whose.rs`, `web/tests/alone.spec.ts`

- [ ] **Step 1: Write the failing tests:** each person has their own inbox, follows, favorites, looks, drafts and quiet hours, and none of anybody else's; reading a line on the owner's phone doesn't read it for others; who is mentioned gets a line, only if they see the issue; "While you were away" leaves out one's own doing; a look can be shared with a team; everything that was there belongs to the owner after the upgrade, byte for byte; **alone:** every screen of the window is the same as before this task.
- [ ] **Step 2: Run, implement, run.** Tables whose key changes are made new and filled in one upgrade, after the usual backup. **Commit:** `git commit -m "core: give the inbox and what one keeps for oneself a person"`

### Task 9: Inviting and suspending
**Files:** Create: `crates/core/src/invites.rs`, `crates/server/src/phone/people.rs`. Modify: `pair.rs`, `post.rs`, `online/src/boxes.ts` (a kind for each box, and how many of each: 3 phones, 10 for people, two for each of five). Test: `crates/core/tests/invites.rs`, `crates/server/tests/people.rs`, `online/test/boxes.test.ts`. **Interfaces, produces:** table `invites(id, name, role, teams, mailbox, by, made_at, ends_at, used_at, ended_at)`; `devices.person_id`; `WindowOp::{Invite, YesThatsThem, EndInvite, Suspend, LetBackIn, SetRole, SetTeamPeople}`.

- [ ] **Step 1: Write the failing tests:** an invitation works once, for a day, and not after it was ended; the text has everything the picture has and says who invites to what; before the owner's yes the other side gets nothing, and the digits are on both screens; "No" ends it; an admin's invitation waits for the owner's yes; the person reads, before they join, that the owner sees everything here; a sixth person is refused with the reason and the number; suspended: from the press on nothing goes out or comes in, also after an old backup was put back; mail they sent while the Mac slept, before they were suspended, is shown to the owner and not done; let back in means a new pairing; one person's trouble doesn't hold up another's bundles; the day of the table above, simulated, stays under half.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server, online: invite people and take them out again"`

### Task 10: Their app
**Files:** Create: `web/person.html`. Modify: `web/src/phone/`, `web/src/store/`. Test: `web/tests/person.spec.ts`

- [ ] **Step 1: Write the failing tests:** on a phone the screens of stage 2, on a computer those of the window, both from storage; no button for what the role doesn't allow, and a changed app that sends it anyway gets a sentence back; My issues, the inbox and Mentions are this person's; no page for crew keys, connections, backups, phones of others; "This board is on <name>'s Mac. It was last awake at 10:42"; an issue that went out of sight while it was open closes with a sentence; suspended clears the storage; browser on a computer: the key can't be copied out there either, and closing the tab for a week keeps it (or the page says to pair again).
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "web: let a person work on somebody else's board"`

### Task 11: The screens for people
**Files:** Create: `web/src/screens/people/`. Modify: `web/src/screens/{team,issue,security}/`. Test: `web/tests/people.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes: people, inviting, one person; a team's people and who may do what; making a team private, with whom it takes off which issues; sharing one issue, with its line on the issue; a team's page (its people, crew, documents and links).
- [ ] **Step 2: Write the failing tests, run, implement as drawn, run.** Handing an issue to a person works like handing it to an agent. **Commit:** `git commit -m "web: add the screens for people and their teams"`

### Task 12: Prove it, and the attack
**Files:** Create: `docs/notes/stage-9f-results.md`. Modify: `docs/security/people.md`

- [ ] **Step 1:** Points 3, 4 and 6 of "It works when", with stand-ins, 20 times each: owner, two phones, five people, all killed and started at random moments.
- [ ] **Step 2: A fresh agent,** who built nothing here, as a guest with a real key and a changed app: read a word of another team; do what the role doesn't allow; make one of the owner's agents do something; stay in after being suspended; learn who else is there. Only against copies on this Mac. **The same by an agent of another model family.**
- [ ] **Step 3:** Each finding gets a failing test, its repair, and the same attack again. **Commit:** `git commit -m "docs, core, server, web: repair what the attack on a shared board found"`

### Task 13: The owner's yes
- [ ] **Step 1: One page for the owner:** what changes when somebody joins, what the attack found, what is left over, how to end it.
- [ ] **Step 2 (owner): Say yes, in your own words, to this page.** Without it part two stays switched off.
- [ ] **Step 3 (owner): First with a test copy** and one real person: invite, work, suspend. Then a week with the real board and one team. Compare Cloudflare's numbers with the table. **Commit:** `git commit -m "docs: record the first weeks with a second person"`

---

# Part three: a company's sign-in. Only after the owner's word

### Task 14: Signing in with the company's account
**Files:** Create: `crates/core/src/sign_in.rs`, `crates/server/src/company.rs`, `sign_in.sql`, `docs/notes/sign-in-trial.md`. Modify: `web/src/phone/`. Test: `crates/server/tests/company.rs` (a small service of our own that signs real answers and can be told to lie), `web/tests/sign_in.spec.ts`. **Interfaces, produces:** tables `companies(id, name, issuer UNIQUE, client_id, lets_in, gives_role, made_at, ended_at)`, `company_people(company_id, subject, person_id, renewed_at, PRIMARY KEY(company_id, subject))`; the client secret and each person's renewal are in the Keychain.
```rust
pub fn who_is_it(answer: &IdToken, company: &Company, keys: &Jwks, phone: &PublicKey, now: Ms) -> Result<Known, NotThem>;      // pure
pub struct LetsIn { pub addresses: Vec<String>, pub domains: Vec<String>, pub groups: Vec<String> }                          // empty lets in nobody
```
- [ ] **Step 1: Try,** with a free Keycloak on this Mac and, if the owner has one, a real company account: does the code come back into an app on the Home Screen? Is a client secret needed (Google asks for one)? Does the service give a renewal, and does that fail when the account is switched off? Write down what happened for each service. What can't be tried isn't offered.
- [ ] **Step 2: Write the failing tests:** an answer with a wrong signature, issuer, name of ours, time or phone is refused, each by itself, and so are "no signature" and a signature by our own public secret; the keys of the service are fetched from its own address, kept for a day, and fetched anew once for an unknown one; an answer is used once; a mail address counts only if the service says it is checked; people are known by their number there, never by their address, so a second person with an old address gets nothing of the first; `lets_in` empty lets in nobody; the role is never admin; a person who is there already is joined only after the owner's yes; the service can't be reached: who is in stays, who isn't waits; no answer, code or renewal is in a log.
- [ ] **Step 3: Run, implement, run.** One way in for the owner always stays: the Mac. So nobody can lock themselves out. **Commit:** `git commit -m "core, server, web: let people sign in with their company's account"`

### Task 15: Coming and going by themselves
**Files:** Modify: `sign_in.rs`, `company.rs`, `jobs.rs`, `web/src/screens/people/`. Test: `crates/core/tests/coming_and_going.rs`

- [ ] **Step 1: Write the failing tests:** who is new and let in gets an account with the role and teams that the owner set, and the owner gets a line; each hour while the Mac is awake every renewal is tried, spread out; a clear no suspends within that hour and says why; no answer: a line after a day, suspended after three; the service being down for everybody suspends nobody on the first day; groups: added and taken away in the tied teams only, people who were put in by hand stay; a group that vanished takes nobody out without the owner's yes; "Ways to sign in" can be limited to the company's for all but guests.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server: let accounts come and go with the company's"`

### Task 16: SCIM, only if question 5 says so
Not planned in detail, on purpose. It needs an address that answers in readable text, so its first step is a design of its own with the attack first, and a yes of its own. Read then: RFC 7643 and 7644; what the company's service really sends; whether the online copy could seal names the moment they arrive and answer with numbers alone.

### Task 17: The attack, and the yes
- [ ] **Step 1:** As Task 12, with the company's service as the enemy, and with a person whose account was taken over.
- [ ] **Step 2 (owner): Say yes to one page,** as in Task 13. Then one real group, for a week. Set the rows marked 9f in `docs/linear-parity.md`. **Commit:** `git commit -m "docs: record what the company sign-in does and what the attack found"`

## What this plan leaves for later

Agents of other people, on their own Macs: that is stage 10's way in, and would need the word of both. Handing the board to another owner: today that means giving them a backup. A board that belongs to nobody's Mac.

## Read for this plan, on 2026-12-26

- **Linear's pages:** Members and roles; Invite members; Teams; Private teams; Sub-teams; Security; Security & Access; Login methods; SAML; SCIM; Audit log; Third-Party App Approvals; Exporting Data.
- **Others:** RFC 7644, the first half (what a service has to answer); the pages on checking answers in `openidconnect`. **Not read yet:** OpenID Connect itself, Keycloak, and what Google, Microsoft and Okta each do. That is Step 1 of Task 14.
- **In the code:** `events.rs`, `people.rs`, `access.rs`, `crew.rs`, `auth.rs`, `keyring.rs`, `0001_init.sql` (`issue_owners`, `events` with its three triggers, `prefs`, `teams`, `crew_teams`).
