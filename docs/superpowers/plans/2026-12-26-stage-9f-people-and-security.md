# Stage 9f: people and security. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner sees on one page everybody and everything that can get in, and in a log what they did. Two people who each have a Nonlinear can share single things: a project, a page, a file, a canvas, a room, a chat. If the owner ever wants others on the board itself, each of them gets in with a key of their own, sees only what they may see, and can sign in with their company's account.

**Architecture:** Three parts that can each be the last. *Part one* is for everybody, also for one person alone, and stays on the Mac. *Part two* adds people, and serves two kinds: somebody with a Nonlinear of their own, who gets single things out of this one, and somebody without, who works on this board. Both come through the online copy of stage 2, as phones do, and the Mac at which a thing is at home decides what each one sees and does. Boards are never merged. *Part three* lets a company's own sign-in say who somebody is. The Mac asks that service itself, so no new door opens.

**Tech Stack:** as in 1b and 2. For part three `openidconnect` (Rust) for the open standard OpenID Connect.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.2, 1.3, 2.1, 2.4 to 2.9 and 2.13 (stage 9f). Which features: the rows marked 9f in `docs/linear-parity.md`. It builds on `2026-12-26-stage-2-the-phone.md` (sealed bundles, pairing, mail) and on `2026-12-26-stage-9e-connections.md`: its Task 2 (reach: who sees what), 10b (the look-through) and 10c ("Send a copy", the way to share that needs nothing of this plan). What can be shared comes from stages 5 (rooms), 7 (pages, files), 8 (canvas) and 12 (chats).

**In plain words, for the owner:** you are one person, so most of this stage is not for you today. **What you need of it is the log, with one page that shows every key and every way in, and a button beside each to close it.** That is part one, and it is small. **If somebody you work with has a Nonlinear, too, there is more:** a button "Share…" at a project, a page or a chat. You choose who, what they may do, and until when. The real thing stays on your Mac, they see it in their own Nonlinear beside their own things, and your two boards never mix. That is the first half of part two. The second half lets somebody onto your board who has no Nonlinear. Part three is for a group with a company's sign-in. All of it is planned here so that nothing built before has to be torn down for it. None of part two and three is built until you say so.

**The small way comes before all of this, with 9e: "Send a copy".** One locked file, and a few words that you say on the phone. It needs no internet service and no pairing.

# The short design

## Who needs what

| | One person alone | Two people, each with a Nonlinear | One person who lets somebody onto the board | A group with a company's sign-in |
|---|---|---|---|---|
| The log, and the page "Who can get in" | **Yes** | Yes | Yes | Yes |
| Putting a finished team away ("retire") | Handy | Handy | Handy | Yes |
| "Send a copy" (9e) | Handy | **Yes** | Yes | Yes |
| "Share…" and "Shared with me" | No | **Yes** | "Share…" | Yes |
| People and invitations | No | **Yes** | **Yes** | Yes |
| Roles, private teams, an inbox for each person | No | No | **Yes** | Yes |
| Sub-teams, team owners | No | No | Rarely | Yes |
| Company sign-in, accounts that come and go by themselves | No | No | No | **Yes** |
| Limits by internet address, claiming a domain | No | No | No | Rarely, see "What it won't do" |

Somebody who runs a copy of their own, alone, is in the first column too.

## What you get

**Part one.** *Who can get in:* the window, each agent's key, each program with a key (9e), each phone (2), each cloud agent (10), each service that Nonlinear itself speaks to (9e), with what it may do, when it was last here, and "Close". One button closes all but the window. *The log:* who changed a setting, a key, a right or a way in, when, and what it was before; also how often somebody was turned away. With filters, and saved as a file. Changes to issues have their history already and are one filter away. *Retire a team:* it can be read but not changed, and is out of the way.

**Part two, for both.** *People* with a name and a picture. *Invite:* a picture to scan, or a text to send. *Share…* at a project, an issue, a page, a file, a canvas, a project's room and a chat: with whom, what they may do ("Can look", "Can comment", "Can change"), until when. Each share has a page: who has it, since when, when they last looked, "Stop sharing". *Suspend:* out at once, everything they wrote stays. One setting turns sharing on. It is off at first, and as long as it is off, "Share…" is nowhere.

**First half, for somebody with a Nonlinear.** They find what you shared under *"Shared with me"*, under your name, beside their own things and never among them.

**Second half, for somebody without.** *Roles. Teams* that only their people see. *Guests* who see only the teams they were asked into. They work in the browser or on the phone, on your board.

**Part three.** *Sign in with the company's account.* Who is new there comes in by themselves with the role you chose. Who is taken out there is out here within an hour. Groups there can be teams here.

**It works when:**
1. Part one: each way in that a test can think of is on the page, and closed with one press; what used that way before gets nothing from then on.
2. Part one: a line in the history that was changed behind Nonlinear's back is noticed at the next look.
3. Part two: a person's phone or Mac never holds a word of what wasn't shared with them. A marker word in every text, name and file of everything else is searched for in what they store, not only on the screen.
4. Part two: suspended or "Stop sharing" in the office, with the Mac on: out within 20 seconds, if their side is looking. If it isn't, as soon as it next asks. With the Mac asleep: out as soon as it wakes, and nothing they did in between counts.
5. Part three: an account that is switched off at the company is out within an hour while the Mac is awake.
6. Five people besides the owner, each working for 8 hours, use less than half of the free allowance, whichever kind they are.
7. Part two: two Nonlinears that share ten things in both directions, broken off and started again at random moments, never have a thing of the other one in their own lists, numbers, search, briefs or backups.
8. Part two: a change that was made while the Mac at home slept says that it waits, and goes in once when it is awake, or says why it couldn't.
9. Part two: a made-up key in the third message after a chat was shared "from now on, too" doesn't leave the Mac by itself, unless the look-through was switched off for that share.

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| A program on this Mac | Change the history in the database's file, so that the log lies. The triggers in `0001_init.sql` stop our code, not somebody who opens the file | A **seal** each hour: a hash over all lines since the last seal, and over that seal. The newest one is kept in the Keychain, in each backup and, with stage 2, on the phone. If they don't fit, the owner is told from when on | It is noticed, not prevented. What happened since the last seal could be changed unseen. Without a phone, a program that also changes the Keychain and the backups could hide it |
| Somebody with the invitation | Get in instead of the right person | It works once, for a day. Both sides see the same six digits, and the owner compares them by voice and says yes. Before that yes nothing is sent | The owner says yes without comparing |
| Any person | See what wasn't shared with them, or a private team | The Mac makes each person's bundle, and only from what they see (9e, Task 2; Task 7b here). What isn't in the bundle can't be found on the other side. A refused "likely duplicate" doesn't name one | Knows that something exists if somebody writes its name into a text they see |
| Any person | Do what their role or right doesn't allow, with a changed app | The Mac checks every piece of mail against one table. The app only hides buttons | Nothing known |
| Any person | **Give the owner's agents orders.** Agents run with the owner's rights on the owner's Mac, so a comment "please run this" could reach further than any role | What anybody but the owner writes is outside text for agents, marked with who wrote it, also a single line in "Done means". An issue that they made isn't offered by `non next` before the owner or one of the owner's agents has looked at it. They can't answer an agent's question as the owner, accept proof, or change how a project works | An agent that follows it anyway. So this is question 3 |
| Any person | Make a mess, or use up the day's allowance | A day's measure for each, at first 200 changes and 20 files. Then their side says "That is all for today" | A small mess, which "Undo what they did since" takes back (stage 5) |
| **The owner, by mistake** | Share a chat with a key in it, or with words of another project | The look-through (9e, Task 10b), and the finished text to read before the first time. What comes later and has something in it waits for the owner | A secret that has no known form and stands nowhere else on this Mac. A picture: nobody looks into it but the owner |
| Somebody who left on bad terms, or anybody who knows the address | Send so many requests that the day's allowance is used up. Then the owner's phone and all others get nothing new until midnight UTC | They are refused before anything is read, and cost no row. But each one counts as a request. The owner is told (stage 2: over 1,000 refused in a day) | It stays possible, as in stage 2, and now more people know the address. It costs nothing, and nothing is lost. The way out is a new address, and then every phone and person pairs again |
| Somebody who was shared with | Pass it on, or keep a copy | Nothing. The window says so before the press: "What somebody has read or copied can't be called back" | All of it |
| Somebody who has left | Keep reading what is on their side | The sealed "cancelled" of stage 2 clears it when it comes. Their key opens nothing new from the press on | What was there until their side reads that message, and what they wrote down |
| **Whoever shares,** against the one who gets it | Give orders to *their* agents by a text; send a screen with a program in it, a bundle that never ends, a file that isn't what it says | All of it is outside text there. It is kept in a file of its own, which no brief, no `non next` and no search of an agent reads. A screen of a canvas shows only its picture there, until "Try it" is turned on, and then it runs in a window without a key. Files have the Mac's mark for downloads. Limits for size, count and depth, checked before anything is saved | An agent that the owner of that Nonlinear let read it, and that follows a text although it is marked |
| Whoever shares, or somebody with their Cloudflare account | Put another app in place of ours | **Somebody with a Nonlinear of their own loads no app from there,** only sealed messages. This closes the hole that stage 2 has to leave open | Somebody without one loads the app from the owner's address, as the owner's phone does. For them the hole stays, and the page says so |
| Somebody who sends a false invitation | Have this Mac call an address of theirs: a router, a program at home, or just to learn where it is | Only the owner of the Mac can take an invitation, by pasting it. The address is shown whole before anything is called. No forwarding, and a private address only after "Use it anyway": the check of webhooks (9e, `where_to`) | They learn this Mac's internet address and when it is on. So does everybody whose invitation one takes, and the page says so |
| Somebody who leaves | Take back what they gave: "delete all my issues" | People can't empty the trash. Everything they moved there can be put back | Nothing known |
| An admin | Make themselves the owner, open a way in, turn off the log | The owner is whoever has the Mac. There is no other way to be the owner, and no role may touch keys of agents, connections, phones of others, backups, folders or the log | An admin can invite people. Each invitation needs the owner's yes, unless the owner has switched that off |
| The company that runs the sign-in | Say that somebody is somebody else | Nothing can: whoever trusts it for signing in trusts it for that. So it can only give the roles the owner allowed for it, never admin at first | It can let itself in as a member |
| Somebody with a stolen sign-in answer | Use it on their own phone | The answer is tied to the one key of the one phone that asked (the *nonce* is the hash of that phone's public key). It is for our name only, a few minutes old, used once | Nothing known |
| A stranger | Sign in with an account of the same kind (any Google account, say) | Only the addresses, domains or groups that the owner named. Nobody is let in for having *an* account | A mistake in that list. The page shows who would be let in |
| Cloudflare | Learn who works here | It sees one more box for each device, not a name, and not whether somebody has a Nonlinear. The page that a sign-in comes back to lies at the online copy's address, so the code is asked for behind the `#`, which browsers don't send. Where a service can't do that, Cloudflare sees a code that is worthless without its second half (PKCE), and only the person's app has that | How many people there are, and when each is there |

## How it works

**What both kinds of people share, and where they differ**

| | Somebody with a Nonlinear | Somebody without |
|---|---|---|
| The way in | The same: an invitation that works once and for a day, six digits on both sides, the owner's yes | |
| The keys, the sealing, the order of messages | The same as for a phone (stage 2) | |
| Who decides | The same: the Mac at which the thing is at home | |
| What they write | The same: mail that is checked, done or refused, and marked with who wrote it | |
| Suspending, the log, the day's measure | The same | |
| What they take part in | Only single things that were shared. They have no role here and see no team | Teams, by a role; also single things |
| Where the invitation goes | They paste it into their Nonlinear | They open the address, on a phone or in a browser |
| Where their key lies | In their Mac's Keychain | In their browser, where it can't be copied out |
| Where they see it | "Shared with me" in their own window | The web app of stage 2 |
| Whose program runs there | Their own | The one that comes from the owner's online copy |
| What their agents can do with it | Read it, if they allow that | They have none here |
| Who needs an account at Cloudflare | **Whoever shares.** Whoever only gets something needs none | The owner |

1. **The owner stays what it is.** Whoever has the Mac and its window is the owner. There is exactly one. Everybody else is a *person* with a key pair of their own on their own phone or computer, exactly like a paired phone. A Nonlinear that takes an invitation is one more such device. So the promise of stage 2 holds: the online copy knows no rules and can't read a word.
2. **Roles, for people on the board.** Few, and checked in one place, `may_person` in the core. The table is how it is at first: **each line has a tick for each role, and the owner changes them.** Only keys, sign-ins, limits of money and these ticks themselves stay with the owner. A guest without a team has nothing but what was shared with them: that is somebody with a Nonlinear of their own, so they need no role of a new kind.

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
4. **Sub-teams.** A team can stand under another, as many levels deep as you like, only never under itself. Statuses and labels can be taken from the ones above. Who is in the lower one of a private team must be in all those above it, except guests.
5. **What was "the owner's" becomes "whose".** Inbox, follows, favorites, saved looks, drafts and quiet hours get a person. That is the real work of part two: these tables are written for one person today.
6. **Their app,** for somebody without a Nonlinear, is the web app of stage 2: on a phone with its screens, on a computer with those of the window, both from the copy they were sent.
7. **Shares.** A share is one thing, one person, one right, and if wanted a last day. It is a line in one table for every kind of thing, also for "one issue shared". Whoever may see something by their role needs no share. What each kind brings:

| Shared | Goes along | Never goes along | The rights there are |
|---|---|---|---|
| A project | Its goal, issues with comments and "Done means", pages, decisions of the shared brain that belong to it, files | Chats, handoffs, questions to the owner, claims, agents' names, accounts, usage, "How to work here", rules, facts about other things | Look, comment, change |
| An issue | The same for this one, with its sub-issues. Not its project | The same | Look, comment, change |
| A page | Its text, pictures and versions from now on. Not the pages inside it, unless they are ticked | Private pages, folders outside of Nonlinear | Look, comment (as soon as stage 7 has notes on a page), change |
| A file | Its newest version, and later ones | Older versions | Look, change (a new version) |
| A canvas | Pictures of it and of its screens, texts and notes | The program inside a screen | Look, comment (a note on a spot), change |
| A project's room | What was said in it, from the day of the share or from the start | One-to-ones, the room for everybody, what two agents write to each other | Look, comment (say something in it) |
| A chat | The words. What tools gave back and files that went along: off, each with a tick | Its instructions, model settings, account, folder | Look; write in it, too, with Task 13c |

   What each right allows, whoever has it:

| | Can look | Can comment | Can change |
|---|---|---|---|
| Read, search, follow, open files | Yes | Yes | Yes |
| Comment, a note on a spot, say something in a room | No | Yes | Yes |
| Change title, text, status, labels, dates, "Done means"; write in a page | No | No | Yes |
| A new issue in a shared project, a file or a new version | No | No | Yes |
| Move to the trash and back, undo | No | Their own comments | What they made or changed themselves |
| Move to "Done" | No | No | Only where the team's rule says that checks are enough. Else it goes to "Needs a check" |
| Accept proof, pass a check, answer a question of an agent, end a claim | No | No | No |
| Hand an issue to one of the owner's agents | No | No | Only with "Your agents do what this person writes". Else it would be an order by another road, and they can ask for it in a comment |
| Share it on | Only with "May pass it on" | The same | The same |
| Move it to another project or team, change how the project works | No | No | No |

   An agent is shown as "an agent of person-a". An issue outside of the share shows as a number that nobody can open, as in 9e. The room of an issue is its comments, so it goes with the issue.
8. **A chat is shared to look at:** "Up to now" (at first) or "From now on, too". "Can write in it, too" is a choice of its own (Task 13c). An answer goes when it is whole, not word by word. With a Nonlinear of one's own there is "Go on from here": it makes a new chat there, on one's own account, with the text so far as its first message. At first that chat only talks (12a), whatever the shared one could do, because its beginning was written by somebody else. It can also be opened to work in a project.
9. **The look-through** (9e, Task 10b) stands before everything that leaves, for both kinds of people. The first time the owner sees the finished text, with what was found blacked out, and says yes. **Later changes can't be read by the owner before they leave,** or nothing would be live. So each one goes through the look-through by itself. Nothing found: it goes, or waits, as you set it for this share. Something found: this one piece is held back, the rest goes on, and the owner gets one line: "Held back: something that looks like a key, in TST-12". Then it is let through, blacked out or kept here.
10. **Pull requests.** Nonlinear gives nobody access on GitHub, and it can't find out who has it: GitHub tells who may see a repository only to somebody with the right to push there, and only for a name on GitHub that we don't know. So: if the repository is public, the link goes along. If not, the other side reads "There is a pull request", without a name, until the owner ticks once for this person: "They can see this repository themselves". What the link opens is then between them and GitHub.
11. **"Shared with me" is a file of its own** in the data folder, `shared-with-me.sqlite`, beside the database and never in it. So "never mixed" doesn't hang on a rule in a hundred queries: no list, number, search, brief or duplicate check of one's own can meet it. It has a search of its own with the name of the person at each hit. It is in no backup, because it is somebody else's and comes again by itself. What one wrote oneself is in one's own database and stays, also after the sharing has ended: one's own comments and answers, and of a page or a description only the pieces that one changed, with the number and a hash of the text they began from. The whole change, with the other one's text in it, waits in `shared-with-me.sqlite`. So a backup never has a word of somebody else's but what stands in a piece that one wrote anew.
12. **Writing in somebody else's thing.** The change shows at once with "Waiting for person-a's Mac", is kept, and goes into the box as mail, as from a phone (stage 2, Task 7). Fields carry `from` and `to`. If the field moved on, both values are shown. Comments always go in. **A page:** each write says which text it began from, and the Mac at home joins by pieces, as stage 7 does. Stage 7 wanted that choice looked at again once several people write. It holds: here, too, whole texts arrive with a beginning, some of them hours later, and no key press is known. A person counts like the owner's phone in that nothing is lost and nobody has to try again, and like an agent in who comes first: if both changed the same piece, the one at home stays, and the other lies beside it for both to see. While somebody writes, the text goes when they pause for 15 seconds, at most once a minute.
13. **The Mac at home sleeps:** what came before can be read, with "as of 9:40 PM". At most five minutes are missing, or 15 seconds if somebody was looking. Changes wait and say so.
14. **Everybody pays and signs in for themselves.** No account or key is ever part of a share, and no plan either, unless the owner lets somebody write in a chat (Task 13c). A share uses the free allowance of the one who shares.
15. **Company sign-in** goes by OpenID Connect, which Google, Microsoft, Okta and free programs such as Keycloak speak. The person's app opens the company's page. What comes back is a short-lived code. The app seals it and sends it to the Mac. **The Mac** exchanges it for the answer, straight with the company's service, and checks who signed it, for whom, when, and for which phone. So a client secret, where one is needed, stays in the Mac's Keychain.
16. **Accounts that come and go by themselves.** *Come:* whoever the owner's list lets in gets an account at their first sign-in. *Go:* the Mac asks the company's service every hour whether the sign-in still holds (it renews it). A clear no suspends at once. No answer for three days suspends too, and tells the owner after the first. *Groups:* if the answer names groups, the owner can tie a group to a team.

## Choices

**How other people reach the board**

| Way | For | Against | |
|---|---|---|---|
| **The online copy of stage 2,** a box for each device *(my pick)* | Free, no new door, nobody in between can read. Built and attacked by then | The Mac has to be awake for changes to arrive. On Cloudflare's free plan about five people fit, see below | **Yes** |
| Nonlinear on a server of the group's own | Always awake, any number of people | Somebody has to run, protect and pay for a server. The server can read everything. All rules about "this Mac only" would have to be thought again | Not planned. A group that needs it needs more than this program |
| Everybody has the whole board and the copies are merged | Works without anybody's Mac | Two agents could claim the same issue, which is the first thing Nonlinear is for | No |
| Two Nonlinears speak to each other directly, at home or by a tunnel | No service in between | The Mac would listen on a network, which it never does. It works only while both are awake | No |

**Where the other one's copy lies**

| Way | For | Against | |
|---|---|---|---|
| In the same database, with a mark | One search, one list | Every query that is ever written has to leave it out. One that forgets it puts a stranger's words into an agent's brief | No |
| **A file of its own** *(my pick)* | Can't be mixed up. Can be taken away whole when the sharing ends | A second search. Links between one's own things and shared ones are only addresses | **Yes** |

**What sharing adds, by the table of stage 2.** Three facts carry it:

- **One box for each device, however many things are shared.** A step holds everything that is new for this person. So a second project for the same person takes no more rows at most. It fills steps that would go anyway.
- **A slower pace than the owner's phone.** For everybody but the owner: a step at most every 15 seconds while they look, else at most every 5 minutes, and only if something changed that they may see. **Their side says whether they look:** each time it asks, `looking` is true or false, and only true makes the pace 15 seconds. That it asks at all means nothing. A Nonlinear says true only while "Shared with me" or a shared thing is in front, the web app while it is open. If nothing was heard for 30 seconds, it counts as false. (Before, this plan had one a minute while nobody looks. With mail and files counted in, five people would have passed the half.)
- **A Nonlinear runs all day, a phone doesn't.** So the other person's Nonlinear asks every 15 seconds with `looking` only while "Shared with me" is in front, else every 5 minutes without it. All of it counts for the one who shares.

What one share adds for one person in a day, at most. A row is written once in and once out:

| Shared | Reckoned with | Steps | Rows |
|---|---|---|---|
| A project | something changes all day; looked at for 8 hours, not for 16 | 1,920 + 192 | 4,224 |
| A page | somebody writes for 2 hours while the other looks | 480 | 960 |
| A canvas | an hour of drawing while the other looks, 20 small pictures | 240 + 20 | 520 |
| A project's room | 200 messages, each by itself | 200 | 400 |
| A chat, from now on | 100 whole answers | 100 | 200 |
| A chat, up to now | once, 1 MB in two pieces | 2 | 4 |
| A file of 6 MB | when it is opened, 12 pieces | 12 | 24 |
| **All of these at once** | one box, so never more steps than the project alone, and the pieces | | **4,292** |

What one person adds in a day, whatever is shared, at the day's measure of 200 changes and 20 files of 6 MB:

| | With a Nonlinear | Without |
|---|---|---|
| Steps, 2,112, each written twice | 4,224 rows | 4,224 rows |
| Mail: 200 changes and 20 wishes for a file, in and out | 440 rows, 220 requests | the same |
| Files, both directions together: 20 × 12 pieces, in and out | 480 rows, 480 requests | the same |
| Asking while they look, 8 hours | 1,920 requests | 1,920 requests |
| Asking while they don't, 16 hours | 192 requests | 0: the app is closed |
| **Together** | **5,144 rows, 2,812 requests** | **5,144 rows, 2,620 requests** |

| A day of the one who shares | Rows of 100,000 | Requests of 100,000 |
|---|---|---|
| The owner's two phones, by stage 2 | 17,760 | 13,440 |
| **Five people with a Nonlinear** | 25,720 | 14,060 |
| **Together** | **43,480 (43%)** | **27,500 (28%)** |
| The same with stage 10's four cloud agents | 48,088 (48%) | 33,644 (34%) |

Five without a Nonlinear: the same rows, and 26,540 requests with the phones. Rows read, at 10 for each request as in stage 2: 275,000 of 5 million. Stored, of the 1 GB that one object may hold: **564 MB at most,** with the first settings. That is ten boxes with 20 MB each and three phones with 6 MB, all of it twice while a new whole takes the place of the old, in each person's box 5 MB of something big that is on its way to them, and in every box 6 MB of mail. If more people or a bigger first whole would go past 900 MB, the Mac sends less text at first and says so. The Mac's own asking doesn't grow: every 15 seconds is what stage 2 has already. The object that holds the boxes is one, so its time awake stays as it is. **There is no limit on how much can be shared.** The first whole has the list of everything, with title, number and size, and then as much text as fits into 20 MB, the newest first. That is 40 pieces and 80 rows at each start of the app at home, and 20 MB is a setting. Everything else comes when it is opened, whatever it is: 2 pieces for each MB, so 4 rows and 4 requests. A chat of 30 MB is 120 rows, a file of 1 GB about 4,100, which is 4% of a day. The page says so before it sends something that big.

**So five people, of both kinds together, fit well into a free day, and there is no highest number.** For each one more the page says what it takes before the press: "A sixth person: 49% of a day". A sixth still fits alone (48,624), but not beside cloud agents, and at 50,000 the Mac slows down for everybody, the owner's phone too, unless that is set otherwise. With a paid plan at Cloudflare these numbers don't count. If each of the five has a second device, each of those adds 576 rows, 2,880 in all. With that *and* four cloud agents it is 50,968, so then the Mac slows down to a step a minute, and says so. All of this is worked out, not measured. Task 12 measures it with stand-ins.

**Company sign-in by SAML,** the older standard, which Linear offers. Its answers are signed XML, and mistakes in checking those have opened many programs. The library for Rust, `samael` (MIT), is at version 0.1.0 of 21 December 2026. *My pick:* no SAML of our own. A group that has only SAML puts a free program such as Keycloak in between, which turns it into OpenID Connect. The page says so.

**Accounts from outside by SCIM,** the standard by which a company's service *pushes* people into programs. It needs an address on the internet that answers at once, in readable text, with the names and mail addresses of everybody. That breaks two promises of stage 2, and with the Mac asleep nobody could answer. *My pick:* asking every hour does the part that matters, which is that somebody who has left is out. SCIM is Task 16 and has a question of its own.

## What it won't do

- **Sign in by email link.** Nonlinear sends no mail, and we know of no free way to send it that would work for everybody's copy.
- **Claim a domain.** Linear needs that because all companies share one service, and one could take another's name. A copy of one's own has nobody to share with. The list of allowed addresses does the same work.
- **Limit by internet address.** Each device has a key that can't be copied out, which says more than an address. A mistake in such a list would lock out the owner's phone on a trip.
- **Look over the owner's shoulder.** No role can. Whoever joins somebody's board should know that its owner sees all of it, and the app tells them before they join.
- **Merge two boards,** or show a shared thing in one's own lists. Who wants it as their own takes a copy (9e, Task 10c), and that one doesn't follow changes.
- **Take back what was read.** "Stop sharing" ends what comes, and clears the copy in the other Nonlinear. Somebody who changed their program, took a picture of the screen or wrote it down has it.
- **Find every secret.** The look-through knows forms and this Mac's own words. It can't know that a harmless sentence is one.
- **Bills, seats, plans.** There are none.

# What only the owner can decide

| | Recommendation | If you say nothing |
|---|---|---|
| 1. How far is this built? | **Part one, with 9e, and "Send a copy" there.** Then the first half of part two, for two people who each have a Nonlinear, once stages 2, 7 and 12a are in use. The second half when there is a real person without one. Part three when there is a real group with a sign-in of its own. Built without anybody who needs them, they would be tried by nobody | Part one |
| 2. The yes to share for the first time, and to let other people in (Task 13) | Asked at the end of each half of part two, with what the attack found. It is separate from the yes for the phone, because now others hold keys | Nobody gets in |
| 3. Do your agents do what other people ask? | **No, at first.** For them it is information, as with every text from outside. You can switch it on for one person, in one share, one team or everywhere | No |
| 4. Does each new person need your yes, also when an admin invites them? | Yes | Yes |
| 5. Accounts by SCIM? | No, unless a group can't do without it | No |
| 6. After you have read something once and shared it: do later changes go out by themselves? It is a setting at each share. How should it stand at first? | **They go, if the look-through finds nothing.** What it finds waits for you | As recommended |
| 7. May your agents read what others share with you? | No, until you turn it on for one thing. What they read goes to their company, as everything they read | No |
| 8. "Their agents may take issues here, too" (Task 13b) | Later, if both of you want it. It lets another person's programs take part in your work | It isn't built |

# What can be set

Nonlinear says what can go wrong, and the owner chooses. What gives rights or costs money is always in sight. "Folded" means under "More options". The first choice is in bold. Each is a line at the task that is named.

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| Later changes of a share | **Go, if nothing is found** / Wait for me / Go without being looked through | "Without the look-through a key in the text goes out, too." | The window "Share…", in sight | 7c, 11b |
| A shared chat | **Can look** / Can write in it, too | "What they write there is an order for your agent, and it uses your plan." | "Share…", in sight | 13c |
| May pass it on | **No** / Yes | "Then others come in whom you didn't choose." | "Share…", in sight | 7b, 11b |
| Your agents do what this person writes | **No** / In this share / In a team / Everywhere | "Their words can lead your agents. Whoever takes over their account can do that too." | At the person, in sight. It is one more line on the list "People you trust" (stage 3, Task 8) | 6, 7b |
| What each role may do | **As in the table** / a tick for each line | "Somebody with more rights can undo your work." | People, in sight | 6, 11 |
| May agents share, or let through what is held | **No** / Yes, for one agent or all | "Then an agent decides what others get to read." | The table "What agents may change", in sight | 11b |
| Each new person needs my yes | **Yes** / Not when an admin invites them | "Then somebody can come in while you aren't looking." | People, in sight | 9 |
| An invitation | **Works once, for a day** / longer / more than once | "Whoever finds the text can ask to come in." | Inviting, folded | 9 |
| This Cloudflare account | **Free** / Paid. It is stage 2's setting. With "Free" one may go past our numbers | Free: "Past the day's allowance your phone gets nothing new until midnight UTC." Paid: "Cloudflare can then bill you." | Preferences, Phones, "Your online copy", in sight | 9 |
| One person's day | **200 changes, 20 files** / any number / no limit | "A mistake on their side can then use up your day." | At the person, folded | 7b, 9 |
| How often they get something new | **Every 15 seconds, 5 minutes when nobody looks** / any number | "More often uses more of the day's allowance." | People, folded | 9 |
| What goes along at first | **20 MB** / any number | "More makes each start slower." | People, folded | 7b |
| An address in an invitation that is private or without a lock | **Not used** / Use it anyway | "Only as safe as your network." "Anybody on the way can see that you ask." | Where it is pasted, in sight | 10b |
| "Go on from here" | **Only talks** / Works in a project | "Somebody else wrote its beginning, and your agent goes by it." | Where it is pressed, in sight. The start is in the pane, as for every chat that works (12b) | 10c |
| "Try it" at a screen of somebody else's | **Off** / On, once stage 8 has it | "It runs a program that somebody else made." | At the screen, in sight | 10c |
| How long the log is kept | **For good** / a number of years | "What is gone then is only in your backups, and only as long as those stay." It asks once when it is turned on | "Who can get in", "The log", folded | 2 |

**What has no setting:** an address at which clouds hand out their own sign-ins is never called (9e, Task 7). The log can't be turned off. One home for each thing is how sharing works here, and a copy is the other way.

# The build plan

## Global Constraints

Those of 1b, 2 and 9e, with these additions:

- **One table of roles and rights,** `may_person`, pure, with a line for every action. A new action doesn't compile until somebody has put it in.
- **Nothing leaves but through `leaving::pack`,** which looks through it first (9e, Task 10b), unless the owner switched that off for this share. It is the only function that gives the sealing something for a person. A test reads the source for any other call.
- **What others share never touches one's own tables.** Only `shared_in/` opens `shared-with-me.sqlite`, and nothing else opens both files in one query (no `ATTACH`). A test reads the source for that, too.
- **No program, style, font or page is ever loaded from another person's online copy** by a Nonlinear. It takes sealed frames and nothing else.
- **The app of a person is never trusted.** What it shows is comfort. What counts is what the Mac puts into the bundle, and what it takes out of the mail.
- **A person alone notices nothing of parts two and three:** no "Members" in the menu, no "Share…", no "Shared with me", no role, no empty lists. A test compares the screens before and after.
- **Names and mail addresses of people** are only in the database and its backups. Not in the log file of the server, not in the online copy, not in a webhook without words. The other side learns the name that the owner gave themselves for sharing, and no address.
- **Tests use** `person-a`, `person-b` and the team prefix `TST`. Two Nonlinears in a test are two data folders and two ports on this Mac, with `wrangler dev --local` between them.
- **The log has no switch.** Nobody can turn it off, because it is what everybody else trusts. How long it is kept can be set. By age only what stood in lines on ways in, rights and settings goes, never the history of an issue. The line itself stays, with its time and its kind. Each time that lines are emptied, by age or with the trash, the next seal names them, and the seals from before still fit (Task 2, "What a seal covers"). So what was emptied by the owner's choice is known from what somebody changed.
- New package, part three only: `openidconnect` (4.1.0 of 31 October 2026, MIT). What comes with it is looked up at Task 14. It speaks through `ureq` as set up in stage 2, not through a client of its own.

## Review Focus

1. **A word of a private team, or of anything that wasn't shared, on the side of somebody who may not have it,** also in a count, a notice, a file, a link's title, an old bundle after they were taken out. Pinned in Tasks 7, 7b and 12.
2. **A changed app sends what its role or right doesn't allow.** Pinned in Tasks 6 and 7b.
3. **Somebody is taken out while the Mac sleeps,** or an old backup is put back afterwards. Pinned in Task 9.
4. **A sign-in answer is used by another phone, for another program, or twice.** Pinned in Task 14.
5. **The owner alone sees something of all this.** Pinned in Tasks 8 and 11b.
6. **Something secret in a later change, when nobody reads along any more.** Pinned in Task 7c.
7. **Two Nonlinears with the same number `TST-12`,** or one that is put back from an old backup in the middle. Nothing is mixed, lost or done twice. Pinned in Tasks 10b and 12.
8. **The one who shares is the attacker.** Pinned in Tasks 10b and 12.

## File Structure

```
docs/security/people.md            the table above in full, with the test for each line (Task 5)
crates/core/src/                   doors.rs log.rs seals.rs retired.rs        part one
                                   people.rs roles.rs shares.rs leaving.rs invites.rs     part two, both halves
                                   shared_in/ mod.rs (what others share) homes.rs (whose) sent.rs (what I wrote there)
                                   private.rs whose.rs                        part two, second half
                                   sign_in.rs                                 part three
crates/core/src/migrations/        the next free numbers: log.sql, people.sql, shares.sql, homes.sql, whose.sql, sign_in.sql
crates/server/src/phone/           people.rs (each person's bundles and mail)
crates/server/src/homes/           ask.rs (asks another person's online copy) take.rs (checks and saves what came)
crates/server/src/company.rs       speaks to the company's service, and to nobody else
web/src/screens/security/          who can get in, and the log
web/src/screens/people/            people, invitations, roles, a team's people
web/src/screens/share/             the small window "Share…", a share's page, what is held back
web/src/screens/shared-with-me/    whose, and what; web/src/store/theirs.ts, the carrier for it
web/person.html                    the third entry of the web project: the window's screens on the phone's carrier
```

## What can run side by side

```
part one     1 read and draw ─┬─ 2 doors and log ─ 4 the two pages
                              └─ 3 retire, and what an agent may read
             ─────────────── the owner's word: is there somebody with a Nonlinear? ───────────────
part two     5 threat model ─ 6 people, roles, rights ─ 7b shares ─┬─ 7c what may leave ───┬─ 11b "Share…" ────────┬─ 12 prove and attack ─ 13 the yes
first half                                                         ├─ 9 invite and suspend ┤                       │
                                                                   └─ 10b the other end ───┴─ 10c "Shared with me" ┘
             ─────────────── the owner's word: is there somebody without one? ───────────────
second half  7 private teams ─┬─ 10 their app ──┬─ 12 and 13 once more
             8 whose ─────────┴─ 11 the screens ┘
after that   13c writing in a shared chat: after the first half and 12a, with an attack of its own
last         13b their agents: after stage 10, with the word of both
             ─────────────── the owner's word: is there a group? ───────────────
part three   14 company sign-in ─ 15 coming and going ─ (16 SCIM) ─ 17 attack, and the yes
```

Part one waits for 1b, and for 9e's Tasks 2 and 3. Without stage 2 or 10 their lines simply aren't there. Part two waits for stage 2, in use for some weeks, because its door carries this. It also waits for 9e's Task 10b, and each kind of thing for its own stage: pages and files for 7, chats for 12a, rooms for 5, canvases for the first part of 8. What isn't there yet has no "Share…". The first half needs no private teams, no roles on the board and no "whose", which is the big piece of work here. So two people with a Nonlinear each get theirs much earlier. Task 5 covers both halves at once. Its change to the online copy (more boxes) is the same one that stage 10 needs: whoever comes first makes it. Part three waits for part two.

---

# Part one: for everybody

### Task 1: Read, then draw
**Files:** Modify: this plan, `docs/mockups/*.py`

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it: `Actor`, `Ctx`, `Reach`, `KeyRing`, the table `events` and its triggers, `devices`.
- [ ] **Step 2: Draw,** light and dark: "Who can get in" with one of each kind; closing one, and closing all; the log with filters and one line opened; "The history doesn't fit its seal"; retiring a team with four open issues. Nothing of parts two and three.
- [ ] **Step 3 (owner):** Say yes to the drawings, and answer question 1. **Commit:** `git commit -m "docs: draw who can get in, and the log"`

### Task 2: Core: the doors, the log and its seals
**Files:** Create: `crates/core/src/{doors,log,seals}.rs`, `log.sql`. Modify: `crew.rs`, `prefs.rs`, `apps.rs`, `crates/server/src/{jobs,door,keyring}.rs`, `AGENTS.md` (what stood in lines of the log that are older than the owner chose is one more thing that the program takes away by itself). The triggers of `events` stay as they are: they let what stood in a line become `{"removed":true}`, as emptying the trash does, and never let a line go. Test: `crates/core/tests/{doors,log,seals}.rs`. **Interfaces, produces:** tables `refusals(hour, door, why, times, PRIMARY KEY(hour, door, why))`, `seals(up_to INTEGER PRIMARY KEY, hash BLOB, at)`, `marks(event_id INTEGER PRIMARY KEY, salt BLOB, mark BLOB NOT NULL)`, `emptied(event_id INTEGER PRIMARY KEY, why, at)`, `closed_keys(hash BLOB PRIMARY KEY, at)`.
```rust
pub enum DoorKind { Window, Agent(i64), App(i64), Phone(i64), Person(i64), CloudAgent(i64), Goes(i64) }      // Goes: a service we speak to
pub struct Door { pub kind: DoorKind, pub name: String, pub may: String, pub teams: Option<Vec<String>>, pub last_heard: Option<Ms>, pub made_at: Ms, pub open: bool }
pub enum Topic { Keys, Rights, Settings, WaysIn, Backups, Imports, Exports, TurnedAway, Work }                // each `events.kind` has one: a match, no "else"
Store::doors(&self, ctx: &Ctx) -> Result<Vec<Door>, CoreError>;       Store::close(&self, ctx: &Ctx, door: &DoorKind) -> Result<(), CoreError>;
Store::log(&self, ctx: &Ctx, f: &LogFilter) -> Result<Page<LogLine>, CoreError>;
Store::seal(&self, now: Ms) -> Result<Option<Seal>, CoreError>;       Store::check_seals(&self, noted: &[Seal]) -> Result<Checked, CoreError>;
```
**What a seal covers,** so that emptying a line by the owner's choice doesn't break the seals from before:
- When a seal is made, each new line gets a *mark*: a hash over 16 bytes of chance (the salt) and what stands in the line. The seal is a hash over the seal before it, and for each line its number, time, kind and mark, and then over the rows that `emptied` got since.
- **Emptying** goes in this order, in one transaction: seal first, so that no line goes that was never sealed; then what stood in the line becomes `{"removed":true}`, its salt goes, and `emptied` gets a row; then a new seal. The mark stays. Without the salt nobody can find out from the mark what stood there, not even by trying "yes" and "no".
- **Looking:** for a line that has its text, the mark is made anew from text and salt and compared. For an emptied one the mark that is kept is used, and `emptied` has to name it. So every seal from before can still be made anew and compared. A line that says "removed" and isn't named there is a changed line.
- *What stays possible:* a program that opens the database's file can empty lines and write the row in `emptied` as we do. It can't do that quietly: each emptying is a line of the log itself, with how many and why, and the owner can see that it wasn't theirs. It can't put other words in their place.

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
lines_that_are_too_old_are_emptied_and_every_seal_still_fits()      // also after the trash was emptied, and with 50 seals before and after
an_emptied_line_that_nobody_named_is_noticed()       other_words_in_an_emptied_line_are_noticed()
the_mark_of_an_emptied_line_tells_nothing()          // its salt is gone, in the file and in its log
stopped_in_the_middle_of_emptying_it_is_all_or_nothing()
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 15 passed. The log is a way of reading `events`. There is no second history. It is kept for good at first, not for 90 days as in Linear, and by the owner's setting for a number of years. **Commit:** `git commit -m "core, server: list every way in, and seal the history"`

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

The tasks stand in the order of their numbers. The order of building is in the plan above: the first half is 5, 6, 7b, 7c, 9, 10b, 10c, 11b, 12, 13.

### Task 5: The threat model
**Files:** Create: `docs/security/people.md`

- [ ] **Step 1: Write it before any code of this part:** the table "The attacks first", each line with what they want, what stops them, what stays possible, and the test that shows it. Add: a member's phone in the wrong hands; an admin who falls out with the owner; two members who help each other; text from a person that wants to be a program; somebody who joins and doesn't know what the owner sees; two people who share in both directions and fall out; an invitation that was meant for somebody else; a Nonlinear whose Mac was sold; an agent that talks its owner into sharing something.
- [ ] **Step 2:** An agent of another model family reads only this file and the short design, and names what is missing. Each point is answered in the file. **Commit:** `git commit -m "docs: write down who could attack a shared board and how"`

### Task 6: Core: people, roles and rights
**Files:** Create: `crates/core/src/{people,roles}.rs`, `people.sql`. Modify: `events.rs` (`Actor::Person(i64)`, written `person:<id>`), `crates/wire/src/phone.rs`, `issue_owners` in its table, `asks.rs`. `people.rs` is there today with another meaning ("the owner and the crew as an edit names them"): it becomes `named.rs` first. Test: `crates/core/tests/{people,roles}.rs`. **Interfaces, produces:** tables `persons(id, name, name_key UNIQUE, picture, role, own_nonlinear, made_at, suspended_at, agents_listen)`, `team_people(team_id, person_id, owns, PRIMARY KEY)`; `issue_owners` with `person_id`; `asks.to_person`, `asks.answered_by`.
```rust
pub enum Role { Admin, Member, Guest }           // somebody with a Nonlinear of their own is a guest without a team
pub enum Right { Look, Comment, Change }
pub struct Standing { pub role: Role, pub suspended: bool, pub in_team: bool, pub owns_team: bool, pub made_it: bool, pub shared: Option<Right>,
                      pub passed_to_them: bool }                         // the question that is answered here was passed to this person
pub fn may_person(standing: &Standing, ticks: &RoleTicks, op: &PhoneOp) -> Result<(), NotAllowed>;         // pure; `suspended` is looked at first, then one line for every `PhoneOp`
Store::reach_of_person(&self, person: i64) -> Result<Reach, CoreError>;
// `PhoneOp` (stage 2) gets what only people need: TeamSettings, SetTeamPeople, Share, Unshare, Invite, SetRole, Suspend.
// From the owner's own phone they stay refused, as stage 2 decided.
```
- [ ] **Step 1: Write the failing tests:** the whole table of roles and rights as a test, each action by each standing (a new `PhoneOp` doesn't compile until it has its line); as the table is at first, nobody but the owner accepts what needs "the owner", also not when it was passed to them; a question that was passed to somebody is answered as "person-a, for the owner", and the agent reads who it was; a person can't take an agent's name or the other way round; renaming changes no history; the last admin can go, because the owner is always there; a tick that the owner changed counts at once for every line of the table, and the four things without a tick can't be ticked by any call; suspended means nothing at all, for every role and every action, also for what was passed to them or shared with them before, and all they wrote stays under their name; a question that wasn't passed to them can't be answered by a member or an admin; what a person writes is outside text for agents, unless `agents_listen` is on for that person, in this share, team or everywhere; a database from before has exactly one owner and no people.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core: add people and what each role and right may do"`

### Task 7: Core: private teams and sub-teams *(second half)*
**Files:** Create: `crates/core/src/private.rs`. Modify: `people.sql` (`teams.private`, `teams.above`, `teams.joining`, `teams.who_may`; every question about `above` goes up with `WITH RECURSIVE`, and a circle is refused), `reach.rs`, `phone_copy.rs`. Test: `crates/core/tests/private.rs`, `crates/core/tests/person_copy.rs`. **Interfaces, consumes:** `person_whole` and `person_step` of Task 7b.

- [ ] **Step 1: Write the failing tests:**
```rust
a_bundle_has_no_word_of_what_its_person_doesnt_see()     // marker words everywhere, 300 random changes of teams, roles and shares
a_whole_and_its_steps_give_the_same_for_every_role()     // proptest, as in stage 2, for each role
out_of_a_team_takes_its_words_off_the_phone_at_the_next_step()
a_team_that_becomes_private_takes_those_outside_off_its_issues()      // and the page says whom, before the yes
an_event_a_notice_and_a_count_say_nothing_of_a_private_team()
a_guest_in_a_lower_team_sees_nothing_of_those_above()  // 1, 2 and 20 levels; a team under itself is refused, also around three corners
a_lower_team_takes_statuses_and_labels_and_can_leave_again()
a_file_is_judged_by_its_issue_whoever_knows_its_hash()
```
- [ ] **Step 2: Run, implement, run.** Expected: 8 passed. **Commit:** `git commit -m "core: teams that only their people see"`

### Task 7b: Core: single things, shared *(first half)*
**Files:** Create: `crates/core/src/shares.rs`, `shares.sql`. Modify: `reach.rs`, `phone_copy.rs`, `phone_mail.rs`, `crates/wire/src/phone.rs`, and one line in each place that knows what belongs to a thing: `pages/`, `files.rs`, `canvas/`, `rooms/`, `chats.rs`. Test: `crates/core/tests/shares.rs`. **Interfaces, produces:** table `shares(id, tag BLOB NOT NULL UNIQUE, person_id, what, what_id, may, chat_up_to, goes_on, extras, by, made_at, ends_at, ended_at, last_looked)`, with one open share for each person and thing;
```rust
// `Thing` is that of 9e, Task 10b. A new kind doesn't compile until `brings` and `rights` know it
pub struct Reach { /* as in 9e */ pub things: BTreeMap<Thing, Right> }                                    // beside `teams`: seen by team, or by a share
pub fn rights(what: &Thing) -> &'static [Right];                                                          // the table in "How it works", 7
pub(crate) fn brings(conn: &Connection, what: &Thing) -> Result<Brings, CoreError>;                       // what goes along, and what was left out, in words
Store::{share(&Ctx, &NewShare) -> i64, change_share(&Ctx, id, &ShareChange), stop_sharing(&Ctx, id), shares_of(&Ctx, &Thing) -> Vec<ShareView>, shared_with(&Ctx, person) -> Vec<ShareView>}
Store::person_whole(&self, device: i64, max: usize)      Store::person_step(&self, device: i64, since: i64)      // those of stage 2, made with a reach
// `PhoneOp` gets `Looked { share }` (at most once an hour), `WritePage` (stage 7, Task 21), `Say` (stage 5, Task 14), `NewVersion { file }`, `CanvasNote`, `Draw` (stage 8, Task 2), `PassOn { share, to }`.
```
- [ ] **Step 1: Write the failing tests:**
```rust
no_kind_brings_more_than_its_line_in_the_table()        // marker words in everything around it: chats, handoffs, questions, crew, accounts, "How to work here", facts of others
what_isnt_shared_shows_a_number_and_no_title()          // a relation, a parent, a link in a page, a mention in a chat
an_agent_is_called_an_agent_of_the_owner()              // its name is nowhere: author, branch in a pull request's link, a file's name says who sent it
each_right_does_its_own_and_no_more()                   // every `PhoneOp` by every kind and right; a chat takes none but `Looked`
whoever_may_pass_it_on_gives_no_more_than_they_have()   // the home makes the share; it says who passed it on; stopped for the first, the owner is asked about those behind; a new person still needs the owner's yes, unless that is set
a_late_change_on_a_canvas_loses_neither()               // the one at home stays, the other is in the canvas's list of changes with "Take it"
whatever_is_shared_the_first_whole_fits_and_all_of_it_can_be_opened()       // 21 pages of 1 MB; a project with 3,000 open issues; one chat of 30 MB: each is in the list at once, opens in full, and compares byte for byte; never more than 5 MB of what was asked for lie in the box, also with a file of 1 GB
a_whole_and_its_steps_give_the_same_for_every_share()   // proptest: shares begin, change their right and end while everything moves
something_that_moves_out_of_a_shared_project_is_gone_at_the_next_step()     // and one that moves in is there: the page says so before the yes
a_shared_issue_brings_its_sub_issues_and_not_its_project()
a_share_ends_on_its_day()                               // also if the Mac slept that day: first thing on waking
stopped_stays_stopped_after_an_old_backup()             // the `tag` of an ended share is in the Keychain's list, as closed keys are. It is 16 bytes by chance and never the number of the row, which a restored database gives out again
a_new_share_after_an_old_backup_isnt_an_ended_one()     // shared as row 7, ended, restored from before, shared anew as row 7: the new one goes on, the old one stays ended, its key opens neither, and what was sent for the one is never taken for the other
in_the_trash_the_other_side_loses_it_and_back_again()   // the thing itself; the share stays
an_issue_made_by_a_person_isnt_offered_by_next()        // until the owner or an agent of the owner has looked at it
a_person_changes_one_line_of_done_means_and_only_that_line_is_outside()
a_private_repositorys_name_isnt_there_until_its_tick()  // public: the link; else "There is a pull request"
the_same_piece_of_a_page_changed_by_two()               // the one at home stays, the other lies beside it for both to see
the_days_measure_stops_one_person_and_nobody_else()     // 200 changes, 20 files at first; any number, and none
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 19 passed. The filter stands in the SQL, as in 9e. Nothing is cut at 4 KB here, as it is for the phone: whoever gets a page gets all of it. **The first whole is never too big, and nothing is ever left out without a word:** first the list of everything (title, number, size, when it changed), in as many pieces as it takes, then texts, the newest first, until 20 MB are full. What didn't fit stands in the list with its size, and comes when it is opened: a page or an issue whole, a chat with its last part first and then backward, a file in parts. **In both directions at most 5 MB of something big lie in a box;** the next pieces go when the first were taken. So something of any size gets through, and the online copy never fills up. That is `Want`, as stage 2 has it for cut texts and files. While the Mac at home sleeps, it says "This comes when person-a's Mac is awake". What was opened once stays there. **Commit:** `git commit -m "core: share one project, page, file, canvas, room or chat"`

### Task 7c: Core: what may leave *(first half)*
**Files:** Create: `crates/core/src/leaving.rs`. Modify: `shares.sql`, `phone_copy.rs`, `inbox.rs`. Test: `crates/core/tests/leaving.rs`. **Interfaces, consumes:** `look_through`, `Going`, `Looked`, `black_out` (9e, Task 10b). **Produces:** table `held(id, share_id, what, what_id, event, found, at, decided_at, decided)`; `Store::before_sharing(&self, ctx: &Ctx, new: &NewShare) -> Result<Preview, CoreError>`, `Preview { looked: Looked, left_out: Vec<String> }`; `share` takes the `sha` of what was shown; `leaving::pack(share, piece) -> Pack::{Goes, Held}`; `InboxKind::HeldBack`.

- [ ] **Step 1: Write the failing tests:** what was shown is what goes, and if it changed meanwhile it is shown anew; what was let through is remembered for that place and that text, and asked again when the text there changes; a later change with nothing in it goes at the next step, one with a finding waits and everything else goes on, also what comes after it in the same chat (there it says "One message is held back"); an answer in a chat goes only when it is whole; the owner's inbox has one line for each thing with something held, not one for each finding, and the line never says the secret itself; with "Wait for me" every later change waits, and one press lets all through; with "without being looked through" nothing is held, and the share's page says so all the time; what is held is in no bundle, no log and no name of a file; a picture, a film or a PDF that is added later waits too, with "Nonlinear can't read this. Look yourself"; a new project whose name stands in a shared text is noticed from then on; the same rules for a person without a Nonlinear; ten thousand pieces are looked through in a job, never inside of somebody's change.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core: look through everything before it leaves, also later"`

### Task 8: Core and web: whose is it *(second half)*
**Files:** Create: `crates/core/src/whose.rs`, `whose.sql`. Modify: `inbox.rs`, `follow.rs`, `away.rs`, `quiet.rs`, `prefs.rs`, saved looks, favorites and drafts of stage 4. Test: `crates/core/tests/whose.rs`, `web/tests/alone.spec.ts`

- [ ] **Step 1: Write the failing tests:** each person has their own inbox, follows, favorites, looks, drafts and quiet hours, and none of anybody else's; reading a line on the owner's phone doesn't read it for others; who is mentioned gets a line, only if they see the issue; "While you were away" leaves out one's own doing; a look can be shared with a team; everything that was there belongs to the owner after the upgrade, byte for byte; **alone:** every screen of the window is the same as before this task.
- [ ] **Step 2: Run, implement, run.** Tables whose key changes are made new and filled in one upgrade, after the usual backup. **Commit:** `git commit -m "core: give the inbox and what one keeps for oneself a person"`

### Task 9: Inviting and suspending
**Files:** Create: `crates/core/src/invites.rs`, `crates/server/src/phone/people.rs`. Modify: `pair.rs`, `post.rs` (the slower pace for people), `online/src/boxes.ts` (a kind for each box; how many there may be of each comes from the Mac with the exchange and is no number in the program: 10 for people at first, two for each of five). The online copy isn't told whether a box belongs to a Nonlinear or a browser. **`GET /v1/box/{box}/after/{series}/{n}` gets `looking=0` or `1`,** which the online copy keeps in memory, as it does today with who was there, and hands to the Mac with the next exchange. It costs no row. It tells Cloudflare nothing new, because the pace of asking says the same. For a person's box a missing word means 0; a phone of the owner's always counts as looking, as in stage 2. **Files toward the Mac at home are new here,** because stage 2's phone sends none: a new version, or a picture put into a page. They go as mail in pieces of 512 KB, each with the next number. Stage 2's box takes no more than 6 MB that wait, so at most 5 MB of a file lie there, and the next pieces go when the Mac has taken the first. So a file of any size gets there, and the online copy needs no new rule. Test: `crates/core/tests/invites.rs`, `crates/server/tests/people.rs`, `online/test/boxes.test.ts`. **Interfaces, produces:** table `invites(id, name, role, teams, mailbox, by, made_at, ends_at, used_at, ended_at)`; `devices.person_id`; `WindowOp::{Invite, YesThatsThem, EndInvite, Suspend, LetBackIn, SetRole, SetTeamPeople}`.

- [ ] **Step 1: Write the failing tests:** an invitation works once, for a day at first, or as it was set, and not after it was ended; the text has everything the picture has and says who invites to what; before the owner's yes the other side gets nothing, and the digits are on both screens; "No" ends it; an admin's invitation waits for the owner's yes; the person reads, before they join, that the owner sees everything here; a sixth person sees no closed door: the owner reads what it takes of a day, and can go on; with "Paid" the page names no share of a day and says who can bill; the same text works in a browser and in a Nonlinear, and the owner sees which of the two came; the pace of the table, for a side that looks and one that doesn't; `asking_isnt_looking`: a Nonlinear that asks every 5 minutes for 16 hours, while something changes every second, gets 192 steps and no more, and the first one after "Shared with me" is opened comes within 15 seconds; a file in pieces that breaks off in the middle goes on where it stopped, nothing is done with it before its last piece is there and its hash fits, a comment written after it waits behind it, and one of 40 MB arrives whole while never more than 5 MB of it lie in the box; suspended: from the press on nothing goes out or comes in, also after an old backup was put back, and all shares with this person end; mail they sent while the Mac slept, before they were suspended, is shown to the owner and not done; let back in means a new pairing; one person's trouble doesn't hold up another's bundles; the day of the table above, simulated, stays under half.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "server, online: invite people and take them out again"`

### Task 10: Their app *(second half)*
**Files:** Create: `web/person.html`. Modify: `web/src/phone/`, `web/src/store/`. Test: `web/tests/person.spec.ts`

- [ ] **Step 1: Write the failing tests:** on a phone the screens of stage 2, on a computer those of the window, both from storage; no button for what the role doesn't allow, and a changed app that sends it anyway gets a sentence back; My issues, the inbox and Mentions are this person's; no page for crew keys, connections, backups, phones of others; "This board is on <name>'s Mac. It was last awake at 10:42"; an issue that went out of sight while it was open closes with a sentence; suspended clears the storage; browser on a computer: the key can't be copied out there either, and closing the tab for a week keeps it (or the page says to pair again); single things that were shared stand under "Shared with me" here, too, with the same rights; there is no "Go on from here" at a chat, because there are no accounts of theirs here.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "web: let a person work on somebody else's board"`

### Task 10b: The other end: a Nonlinear that takes part *(first half)*
**Files:** Create: `crates/core/src/shared_in/{mod,homes,sent}.rs`, `homes.sql`, `crates/server/src/homes/{ask,take}.rs`. Modify: `remains.rs` and `home.rs` (the data folder gets a new file), `backup.rs` (which leaves it out), `jobs.rs`, `keyring.rs`, `AGENTS.md`. Test: `crates/core/tests/shared_in.rs`, `crates/server/tests/homes.rs` (two real servers, the online copy of stage 2 that can be told to lie, and a stand-in for a hostile one). **Interfaces, consumes:** `seal`, `open`, `Order::judge` in the direction that the phone's app has had alone until now; `where_to` (9e, Task 7). `doors.rs` gets `Home(i64)`, so that whoever one takes part with stands on "Who can get in", too, under "Where Nonlinear asks". **Produces:** tables in one's own database `homes(id, name, address, mailbox UNIQUE, mac_key, paired_at, series, mail_n, last_awake, ended_at)`, `sent(id, home_id, n, about, kind, mine, began_from, began_hash, state, why, at)`: `mine` has only one's own words (a comment, an answer, the changed pieces), `about` is a number and no title, `why` is a word of ours and never their text; the file `shared-with-me.sqlite`, with the rows as they came, a search, and `waiting(home_id, n, op)`, the whole change as it goes out, until it is answered. If both values have to be shown, theirs is read from there;
```rust
WindowOp::{TakeInvitation { text }, ThoseAreTheDigits, Homes, LeaveHome { id }, Theirs(TheirsOp)}      // TheirsOp::{List, Open, Search, Write(PhoneOp), TakeBack, File, GoOnFromHere, AgentsMayRead}
Settings::others                                                                                       // false in every build for tests, but for 127.0.0.1
```
- [ ] **Step 1: Write the failing tests:**
```rust
no_word_of_theirs_is_in_a_table_a_search_a_brief_or_a_backup_of_mine()      // marker words; every `Op` that there is, by the owner, an agent and an app
an_edit_of_their_page_leaves_only_my_pieces_in_my_backup()                  // a marker word in each piece of a page of 40, also in the old words of the 2 that I change; while it waits, refused, done, and with both values shown
a_waiting_edit_after_an_old_backup_is_put_together_again()                  // from my pieces, once the text they began from is there again; if it isn't, "Put this in again" shows them
the_same_number_on_both_sides_stays_two_things()        // TST-12 here and there; a link in my text only ever means mine
an_address_is_shown_before_it_is_called_and_a_private_one_needs_a_press()   // "Use it anyway"; all ways of writing it, as in 9e; no forwarding
an_answer_that_isnt_a_frame_is_dropped_unread()         // a page, 1 GB, one that never ends, a program, a style sheet
a_bundle_that_is_too_big_too_deep_or_nonsense_changes_nothing()             // checked whole, saved in one step; the last good state stays
what_i_wrote_waits_and_goes_in_once()                   // 200 changes, 20 breaks, both sides stopped hard at random
a_change_that_was_refused_says_why_and_keeps_my_words()
an_old_backup_of_mine_goes_on_with_the_right_number()   // the Mac at home says which mail it took last; the Keychain has it, too
an_old_backup_at_their_side_is_a_new_series()           // and nothing that was ended there comes back
the_sharing_ends_the_copy_goes_and_my_words_stay()      // only by the sealed message; an empty or unknown box takes nothing away
leaving_by_myself_tells_them_and_clears_my_side()
agents_read_nothing_of_it_until_i_say_so_and_then_marked()                  // `non shared`, for one thing, only looking, with the name of the person
one_silent_home_doesnt_hold_up_another_or_my_own_phone()
asking_goes_down_to_every_five_minutes_when_nobody_looks()                  // and at once when "Shared with me" is opened
without_a_home_nothing_is_asked_anywhere()              // no call, no timer
```
- [ ] **Step 2: Run, implement, run.** Expected: 17 passed. `AGENTS.md` lists what the program takes away by itself, and what it saves without a line in the history. The copy of what others share belongs into both lists. If stage 10 came first, the sealing is in `crates/seal` already; else it is taken out of the phone's folder here. **Commit:** `git commit -m "core, server: take part in what another Nonlinear shares"`

### Task 10c: Web: "Shared with me" *(first half)*
**Files:** Create: `web/src/screens/shared-with-me/`, `web/src/store/theirs.ts`. Modify: `screens/shell/`, `keys.ts`. Test: `web/tests/shared-with-me.spec.ts`. **Interfaces, produces:** a third `Carrier`, beside the window's and the phone's, that asks `TheirsOp`. The screens are the ones that are there: issue, project, page, file, canvas, room, chat.

- [ ] **Step 1: Write the failing tests:** taking an invitation: paste, see from whom and from which address, compare six digits, wait for their yes; things stand by person, with what each is, what I may do, and "as of 9:40 PM"; the same head stands above each open thing, in words and not by color alone; no button for what the right doesn't allow, and none for handing to an agent of mine or claiming; "Share…" is there only with "May pass it on", and names whose it is; a change says "Waiting for person-a's Mac", "Done", or why not, and both values if it moved on; a piece of a page that both changed lies beside; `⌘K` finds shared things under a title of their own, below one's own; "Go on from here" opens a new chat on an account that I pick, says that the beginning is by somebody else, and only talks unless "Works in a project" was chosen, which begins in the pane; a screen on a shared canvas has "Try it" only after it was turned on, and then in stage 8's window without a key; what I wrote is there after the sharing ended; "Leave this" asks once; the switch "My agents may read this", off, with one sentence on what it means; keyboard, VoiceOver, 960 by 640, light and dark.
- [ ] **Step 2: Run, implement as drawn, run.** **Commit:** `git commit -m "web: show what others share, beside one's own"`

### Task 11: The screens for people *(second half)*
**Files:** Create: `web/src/screens/people/`. Modify: `web/src/screens/{team,issue,security}/`. Test: `web/tests/people.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes: people, inviting, one person; a team's people and who may do what; making a team private, with whom it takes off which issues; a team's page (its people, crew, documents and links).
- [ ] **Step 2: Write the failing tests, run, implement as drawn, run.** Handing an issue to a person works like handing it to an agent. **Commit:** `git commit -m "web: add the screens for people and their teams"`

### Task 11b: The window "Share…", and a share's page *(first half)*
**Files:** Create: `web/src/screens/share/`. Modify: `web/src/screens/{project,issue,docs,files,canvas,rooms,chats,preferences,security,inbox}/`. Test: `web/tests/share.spec.ts`

- [ ] **Step 1: Draw first,** and get the owner's yes. The list is at the end of this plan.
- [ ] **Step 2: Write the failing tests:** with the setting off, "Share…" is nowhere, also not in `⌘K` or a menu; the small window has three lines, with whom, what they may do, until when, with "Can look" and no end chosen at first; it says before the press what goes along, what doesn't, and "What somebody has read or copied can't be called back"; it names what the other's agents could do with it; the text with what was found stands there before the first yes, can be read to its end by keyboard, and each black place says what kind of thing was there; "Let all through" says how many keys are among them; a project names what will go along by itself later (new issues, new pages); a chat has "Up to now" chosen, and tool results and files unticked; the thing itself shows with whom it is shared; a share's page has who, since when, last looked, their right, what is held, and "Stop sharing", which works at once; all shares stand on one page under Preferences, and each person on "Who can get in" with "Close"; no agent, app or `non` can share, change or let through anything, unless the owner ticked that for an agent; without an online copy (stage 2) the window offers "Send a copy" and says what is missing.
- [ ] **Step 3: Run, implement as drawn, run.** **Commit:** `git commit -m "web: share a single thing with somebody, and stop again"`

### Task 12: Prove it, and the attack *(for each half)*
**Files:** Create: `docs/notes/stage-9f-results.md`. Modify: `docs/security/people.md`

- [ ] **Step 1:** Points 3, 4 and 6 to 9 of "It works when", with stand-ins, 20 times each: owner, two phones, five people, all killed and started at random moments. First half: the five are Nonlinears, two of which share back. The rows and requests that were counted stand beside the tables of this plan. **2,000 random lies** of the online copy, as in stage 2: nothing done twice, nothing lost without a word.
- [ ] **Step 2: A fresh agent,** who built nothing here, as a guest with a real key and a changed app: read a word of another team; do what the role doesn't allow; make one of the owner's agents do something; stay in after being suspended; learn who else is there. In the first half also: get a made-up secret past the look-through; read a word of a project that isn't shared, through a chat, a page, a picture's name or a number. **Then from the other side,** as the one who shares, with a changed Nonlinear: make an agent of the other one do something; run something in their window; get into their own lists; have their Mac call an address at home; fill their disk. Only against copies on this Mac. **The same by an agent of another model family.**
- [ ] **Step 3:** Each finding gets a failing test, its repair, and the same attack again. **Commit:** `git commit -m "docs, core, server, web: repair what the attack on a shared board found"`

### Task 13: The owner's yes *(for each half)*
- [ ] **Step 1: One page for the owner:** what changes when something is shared or somebody joins, what the attack found, what is left over, how to end it. The same page for whoever is on the other side, in their words: what the owner sees of them, and what they let in.
- [ ] **Step 2 (owner): Say yes, in your own words, to this page.** Without it part two stays switched off: the setting says "Not yet". The yes to the first half isn't one to the second, and the yes to the phone is neither.
- [ ] **Step 3 (owner): First with a test copy** and one real person: invite, share, work, stop, suspend. Then a week with the real board and one team. Compare Cloudflare's numbers with the table. **Commit:** `git commit -m "docs: record the first weeks with a second person"`

### Task 13c: Writing in a shared chat *(after the first half has its yes)*
**Files:** Modify: `shares.rs` (`Right::Write`, for a chat only), `crates/wire/src/{phone,chats}.rs` (`PhoneOp::SayInChat`, `SaidBy::Person(i64)`), `crates/core/src/{chats,chat_says}.rs`, `crates/server/src/chats.rs`, `web/src/screens/{share,shared-with-me,chats}/`. Test: `crates/core/tests/shared_chats.rs`, `crates/server/tests/shared_chats.rs`

What somebody else writes there goes to the owner's agent as a turn, on the owner's account. What each company says about letting somebody else use an account is looked up first and stands beside the choice as "<Company>'s rule", with the day.

- [ ] **Step 1: Write the failing tests:** it is off, and the sentence and the company's rule stand beside it without a press; each message says who wrote it, on both sides and to the model; two who write at once stand in a row, and none is lost or sent twice; the owner sees how much of the plan it used and can end it in the middle; in a chat that works, every "May I?" still goes to the owner alone; the Mac asleep: it waits and says so; "Stop sharing" ends it, also for what still waits; an old message isn't sent days later without a yes.
- [ ] **Step 2: Run, implement, run. Then the attack** (a person who tries to get the agent to do more than the chat may) **and a yes of its own.** **Commit:** `git commit -m "core, server, web: let somebody write in a shared chat"`

### Task 13b: Their agents may take issues here, too *(last, with the word of both)*
Not begun before stage 10 is live, the first half has been in use for some weeks, and both people have said yes, each in their own Nonlinear and for one project.

**The way in is stage 10's,** with one difference: the other Nonlinear stands where the container stood. Their agent runs `non` as always. Their Nonlinear carries the call as mail to the home of the issue, and brings the answer back. **The claim is decided at that one home,** in the same step as for every other agent, so two can't have it. What such an agent may ask for is `CloudOp`, as it is there. It is shown as "an agent of person-b" and marked like everybody from outside.

- [ ] **Step 1: A design of its own first,** with the attack first, in `docs/security/people.md`. What it has to settle: what their agent learns of this project's rules, and that it can't be made to follow them; who checks its work (never one of its own side); whose GitHub it uses (their own, so they need access there); what it costs whom (each their own plan); that the other person vouches for all of their agents with one key; how a yes is taken back by either side in the middle of a claim.
- [ ] **Step 2: The numbers.** Four such agents add what four cloud agents do, 4,608 rows. Four of both kinds together fit into a free day beside five people. More can be let in, and the page says what they take, as for people.
- [ ] **Step 3: Write the failing tests:** one issue, an agent here, one there and one in the cloud, 1,000 times: exactly one claim; while the Mac at home sleeps, a claim is told in 5 seconds with the sentence that every agent knows, and none is made later; only issues of the one project; the owner sees whose agent has what; the yes taken back by either side ends all claims with a handoff; nothing of the other person's own board comes along with a call.
- [ ] **Step 4: Run, implement, run. Then the attack and a yes of its own,** by both. **Commit:** `git commit -m "core, server: let another person's agents take issues of a shared project"`

---

# Part three: a company's sign-in. Only after the owner's word

### Task 14: Signing in with the company's account
**Files:** Create: `crates/core/src/sign_in.rs`, `crates/server/src/company.rs`, `sign_in.sql`, `docs/notes/sign-in-trial.md`. Modify: `web/src/phone/`. Test: `crates/server/tests/company.rs` (a small service of our own that signs real answers and can be told to lie), `web/tests/sign_in.spec.ts`. **Interfaces, produces:** tables `companies(id, name, issuer UNIQUE, client_id, lets_in, gives_role, made_at, ended_at)`, `company_people(company_id, subject, person_id, renewed_at, PRIMARY KEY(company_id, subject))`; the client secret and each person's renewal are in the Keychain.
```rust
pub fn who_is_it(answer: &IdToken, company: &Company, keys: &Jwks, phone: &PublicKey, now: Ms) -> Result<Known, NotThem>;      // pure
pub struct LetsIn { pub addresses: Vec<String>, pub domains: Vec<String>, pub groups: Vec<String> }                          // empty lets in nobody
```
- [ ] **Step 1: Try,** with a free Keycloak on this Mac and, if the owner has one, a real company account: does the code come back into an app on the Home Screen? Is a client secret needed (Google asks for one)? Does the service give a renewal, and does that fail when the account is switched off? Write down what happened for each service. What can't be tried isn't offered.
- [ ] **Step 2: Write the failing tests:** an answer with a wrong signature, issuer, name of ours, time or phone is refused, each by itself, and so are "no signature" and a signature by our own public secret; the keys of the service are fetched from its own address, kept for a day, and fetched anew once for an unknown one; an answer is used once; a mail address counts only if the service says it is checked; people are known by their number there, never by their address, so a second person with an old address gets nothing of the first; `lets_in` empty lets in nobody; the role is admin only if the owner chose that; a person who is there already is joined only after the owner's yes; the service can't be reached: who is in stays, who isn't waits; no answer, code or renewal is in a log.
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

Things that others share on one's own phone: they would go from their Mac to one's own Mac and from there through one's own online copy, so nothing is missing but the work and a row in the numbers. Sharing a team, a saved view or a whole Nonlinear. Handing the board to another owner: today that means giving them a backup. A board that belongs to nobody's Mac.

## Screens that have to be drawn for the first half

Each in light and dark, at 1440 × 900 and 960 × 640. The second half has its own list in Task 11.

1. "Share…" with one person known, with nobody known yet, and what it says before the press.
2. The text before the first time: a chat with four black places of different kinds, one opened with "Show it", "Keep it black", "This is no key"; the same with nothing found; a list of files that nobody can look into.
3. A chat's own choices: "Up to now", "From now on, too", tool results, files.
4. A share's page, and all shares in Preferences, with the setting that turns it on.
5. "Held back" in the inbox and on the thing.
6. Inviting: the text to send, six digits on both sides, "Yes, that's them", waiting, ended.
7. The other side: pasting an invitation, the address, the digits, what it says before joining.
8. "Shared with me": empty, with two people and six things, one of them asleep.
9. One open issue, page and chat of somebody else: the head with name and time, a change that waits, one that was refused, both values, a piece of a page beside another.
10. "Go on from here", with the choice of the account.
11. The sharing ended, with one's own words kept; "Leave this".
12. The free allowance is used up; a sixth person, with what it takes of a day.
13. The settings of a share with their sentences: later changes, "Can write in it, too" with a company's rule, "May pass it on", "Your agents do what this person writes"; and "More options" with the numbers.
14. "Use it anyway" at a private address; "Works in a project" at "Go on from here"; "Try it" at a screen of somebody else's.
15. The ticks in the table of roles; how long the log is kept, with its one question.

## Sentences that have to change elsewhere

Others are at work on these files, so they are listed here and not changed. Nothing of it is true before Task 13 has its yes: until then the new sentences say "planned".

| File | Place | What it should say |
|---|---|---|
| The design | 1.5, row 9 | "In six parts" gets: sharing single things with somebody who has a Nonlinear of their own is in the last one, "Send a copy" in the fifth |
| | 1.6, a new point | What you share can't be called back once somebody has read it. While your Mac sleeps, the others see the last state, with the time |
| | 1.7, "What you asked for" | A new line: sharing with other people who have their own Nonlinear, asked for on 2026-12-27. One home for each thing, two boards are never merged |
| | 1.7, "Moving from Linear is one-way" | At first. A team can be kept in step with another tracker, if the owner switches that on (9e, Task 13b) |
| | 1.8 | Two rows: "Share projects, pages and chats with somebody who has a Nonlinear": 9f, first half. "Send a copy as one file": 9e |
| | 2.1, point 8 | The list in brackets gets "what other people share or send" |
| | 2.4, the picture and "Online copy" | It passes bundles between the Mac and phones, and between two people's Macs. A Mac can also ask another person's online copy |
| | 2.4, "Server", and 2.9, "from the Mac itself only" | At first. The owner can open one more door for what they tick (9e, Task 15b) |
| | 2.5, "`events` is never edited" | Never edited, but what stood in a line can be emptied: with the trash, as today, and by age in lines on ways in, rights and settings, if the owner chose that |
| | 2.5, main records | `persons`, `shares`, `held`, `homes`, `sent`; and that what others share lies in a file of its own, which isn't part of the database |
| | 2.5, rules: "Two things are saved without an event" | It says two, `AGENTS.md` three. The copy of what others share is one more |
| | 2.9, "Three levels" | Beside owner, crew and read only there is a *person*, with a role or a right, never the owner's |
| | 2.9, first point | "The Mac collects the phone's changes" is also true for people's. A Mac that takes part collects from another address, after its owner pasted an invitation |
| | 2.10 | What others share is in no backup |
| | 2.13, 9e | "importers and exports" gets "one project, page or chat as a sealed file" |
| | 2.13, 9f | "These matter if others run their own copy" is no longer the whole reason: "and if two people who each have a Nonlinear work on something together". Its two halves |
| | 2.14 | A new row, stage 9e: a package for sealing with words, see Task 10c there |
| README of the plans | The table, row 9 | "9f: part one with 9e; part two in two halves, the first for somebody with a Nonlinear" |
| | Lanes, "later" | 9e's Tasks 10b and 10c can come right after 9e's Tasks 9 and 10 and 12a. 9f's first half after 2, 7 and 12a. Task 13b after 10 |
| Stage 2 | Task 6, the addresses, and "who is looking" | Whoever asks says whether they look (`looking`). For the owner's phone nothing changes |
| Stage 2 | "What this plan leaves for later" | Bundles to people go at a slower pace, and the Rust side opens what goes "to the phone", too |
| Stage 3 | Task 8 | The list "People you trust", which 9e and 9f only read. The part that compares both sides is built for any service, because 9e's Task 13b uses it |
| Stage 5 | "What it won't do", "No secret rooms" | A project's room can be shared. What a person says there is outside text, and no agent is told of it unless `agents_listen` is on |
| Stage 7 | The hard part: "If several people ever write here (9f), this choice is looked at again" | It was, here, and it holds |
| Stage 8 | "Try it", and Task 2 | "Try it" can also be turned on for a screen of somebody else's. A person can draw, too: if their change comes late, the one at home stays and theirs is in the list of changes |
| Stage 9d | Task 8, `Doubt` | The search for names, folders and addresses is 9e's `look_through`, with the same kinds. There it asks; it blacks nothing out |
| Stage 10 | "What it won't do" and "Agents of other people" | Task 13b here |
| Stage 12 | "What this plan leaves for later", "Sharing a chat" | 9e, Task 10c, and 9f, Task 7b |

## Read for this plan, on 2026-12-26 and 27

- **Linear's pages:** Members and roles; Invite members; Teams; Private teams; Sub-teams; Security; Security & Access; Login methods; SAML; SCIM; Audit log; Third-Party App Approvals; Exporting Data.
- **Others:** RFC 7644, the first half (what a service has to answer); the pages on checking answers in `openidconnect`. **Not read yet:** OpenID Connect itself, Keycloak, and what Google, Microsoft and Okta each do. That is Step 1 of Task 14.
- **In the code:** `events.rs`, `people.rs`, `access.rs`, `crew.rs`, `auth.rs`, `keyring.rs`, `0001_init.sql` (`issue_owners`, `events` with its three triggers, `prefs`, `teams`, `crew_teams`).
- **For sharing, on 2026-12-27:** GitHub on who may ask for a repository's people ("The authenticated user must have push access to the repository to use this endpoint"), `docs.github.com/en/rest/collaborators/collaborators`. The page was read through a tool that sums up. Cloudflare's limits are those of stage 2's plan and were not read again. The plans of stages 2, 5, 7, 8, 9d, 9e, 10 and 12, as they are in main on that day.
- **Not known:** whether a Worker answers two programs of the same Mac without a browser check (stage 2, Task 3, tries it for one); how long a whole of 20 MB takes on the free plan; how often the other person's Mac is awake at the same time, on which it depends how live a share feels.
