# Stage 2: your phone. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner opens Nonlinear from the iPhone's Home Screen, sees who is doing what, answers from anywhere, also while the Mac sleeps or there is no internet, and is told when something needs them.

**Architecture:** The real database stays on the Mac. A small online copy, one program and one small database on Cloudflare's free plan, passes sealed bundles between the Mac and each phone and knows no rules. The phone runs the web app of 1b with its own screens and keeps what it has seen. Every change from the phone goes through the core on the Mac. Notices go from the Mac to Apple directly.

**Tech Stack:** as in 1b, plus Cloudflare Workers with one SQLite Durable Object, HPKE (RFC 9180) through `hpke` (Rust) and `@hpke/core` (web), Declarative Web Push through `web-push-native`, IndexedDB through `idb`.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.4, 1.6, 2.2, 2.4, 2.9, 2.13 (stage 2) and 2.14. The look: the 33 drawings of `docs/mockups/phone.py` (branch `draw-phone`), which the owner said yes to on 2026-12-26. They take the place of PhoneWaiting and PhoneIssues; PhoneRoom stays for stage 5. Which features: the rows marked 2 in `docs/linear-parity.md`. It builds on `2026-12-26-stage-1b-the-window.md`.

**In plain words, for the owner:** when this plan is finished, Nonlinear is on your iPhone's Home Screen. You can read your open work, answer questions and change issues there, even on a plane; what you did is sent when you open the app with internet again. The words are locked on your Mac and unlocked only on your phone, so the company that passes them on can't read what it stores. You pair a phone by pointing it at a picture on your Mac, and you can cancel a phone with one press. **Connecting your phone and your Cloudflare account has a guided way:** one thing to do on each page, a button to the right place, and Nonlinear looks by itself whether it worked. You don't need Terminal. For Cloudflare you make a key there, paste it once, and Nonlinear forgets it right after. You can stop anywhere and go on later. If a step fails, it says what came back and what to try first, and an agent can explain it. Whatever is connected later gets the same kind of way. Nothing goes on the internet until it has been attacked by an agent who didn't build it, and until you have said a separate yes.

# Checked again on 2026-12-26, in the evening
**Nothing in this plan has begun to cost money, and none of it needs a card.** Cloudflare's page on Workers says "no credit card required", and every free limit in the tables below still stands (pages dated 2026-11-06 to 2026-12-23). Apple's page still says that notices need no paid membership. The one thing nearby that does ask for a card is Cloudflare's own sign-in in front of a page (Access): its setup asks for payment details even on the free plan. So it stays out.

What was different, and is corrected below:

| Was | Is |
|---|---|
| When the rows of a day are used up, more writing fails | The whole object doesn't start until midnight UTC, not even for what reads nothing. So a phone that is canceled then is shut out by the Mac at once, but its box online is only emptied after midnight |
| Upgrading to a paid plan takes the owner's hands in Cloudflare's pages | Since 2026-11-25 a program that is signed in can do it, if the account has a card on file. So: an account without a card |
| WebKit has an open report about X25519 keys | Repaired in WebKit on 2026-11-09. No release note says which iPhones have it, so P-256 stays |
| `take_mail` calls the core's own functions inside one change | `Store::write` would wait for itself for ever. The number of the mail is noted by `write` itself (Task 7) |
| The refusal of `*.workers.dev` is in `check-private.sh` | That one skips itself on GitHub. It goes into `check-names.sh` |
| A page of its own for phones on the Mac; "While you were away" by project | A page in Preferences; "may need a look" and "went well", as drawn |

# The short design
## What you get
**On the phone:** Waiting on you, Inbox, Issues, one issue with its talk, New issue, Search, Crew, and a small settings page. "Go through all" takes the owner from one waiting thing to the next. An answer waits five seconds and can be taken back. The phone looks like the Mac, unless something else is chosen on it. **On both:** an inbox in two parts (what matters, and the rest), with a summary of what happened while you were away at its top, following an issue or a project, and quiet hours. "While you were away" is a part of the Inbox, never a place of its own. **Notices on the phone** with a name and a kind of event, such as "agent-a has a question", and a number on the icon; at first never a word of an issue. **On the Mac:** a page "Phones" in Preferences, to pair, see and cancel phones, to choose how much goes along, and to switch the whole thing off.

**It works when:**
1. In flight mode, with the Mac asleep, the app opens within 2 seconds and shows all it had, with the time. (After 30 days without a word from the Mac, or what is set: only what waits to be sent.)
2. An answer from the phone reaches the agent within 20 seconds while the Mac is awake, and within 20 seconds of waking otherwise.
3. 200 changes made without internet, sent over a connection that breaks 20 times, each arrive exactly once.
4. A cancelled phone can't read or change anything new from the press on, also after an old backup of the database is put back.
5. A marker word in an issue is nowhere in what the online copy stores, receives or writes down.
6. A full working day uses less than 30% of the free requests and rows.

## How it works
1. **Bundles.** The Mac makes a *whole* (everything the phone should hold) and then *steps* (what changed since). It seals each for one phone, which means it locks it so that only that phone can open it, and puts it into that phone's box online. A whole goes in pieces of 512 KB, so a broken connection goes on where it stopped. The phone asks for what comes after the last one it has.
2. **What the phone holds:** all open issues with description, "Done means", the last handoff and the last 20 comments; those finished in the last 14 days; every open question; the crew; 200 inbox lines; 30 days of what "While you were away" sums up; number and day of the last backup. At most 6 MB. These numbers are how it is at first, see "What can be set". A text over 4 KB is cut, with "The rest is on your Mac". A picture or PDF up to 6 MB is fetched when asked for, while the Mac is awake. A PDF opens in the iPhone's own viewer, outside of the app.
3. **Mail.** What the owner does on the phone shows at once with the mark "Waiting for your Mac", is kept on the phone, and goes into the box when there is internet. The Mac takes it out in order, checks it, does it through the core, and its next step says what came of it. What was sent while the Mac was asleep or switched off is taken when it is back. **An answer waits five seconds first.** Until then "Take back" ends it. Leaving the app counts as done: it is sent at once then, or a quick answer would lie on the phone until the app is opened again. **"Take back" for the rest** works for what no send was ever tried for. A piece of mail gets its number at the first try, not when it is written, so nothing that is taken back leaves a gap. After that nobody knows whether it arrived, and the button is gone.
4. **Changed meanwhile.** Edits carry `from` and `to`, as in 1b. If the field has moved on, nothing is changed and the phone shows both values. Comments always go in. An answer to a question that was closed meanwhile goes in as a comment on the issue, and the phone says so.
5. **Pace.** The Mac asks the online copy every 5 seconds while a phone is looking, else every 15. It sends a step at most every 5 seconds while a phone is looking, else at most once a minute, and only when something changed. While a phone is looking, one goes even if nothing changed, at least every 5 minutes or as often as the allowance allows. Each says by when the next one comes. When that has passed by the phone's own clock, it calls the Mac asleep. It always shows the Mac's time that stands in the step, and never believes what the online copy says of the Mac. So the copy is at most a minute old when the Mac falls asleep.

## The guided way: a walk
*(Asked for by the owner on 2026-12-27.)* A **walk** is a list of steps that connects one thing. Every connection in Nonlinear has one, and all of them use one part (Task 10b). This stage has the first two, the phone and Cloudflare (Task 10c). Whoever comes after only writes steps.

- **Before the first step:** what one needs, what it costs, how long it takes, and what one gets. "Later" is always there. How long it takes is measured before it is written down, and until then it isn't there.
- **One thing on each page:** one sentence, a small picture, a button that opens exactly the right page, and "You should see this now".
- **Nonlinear looks by itself** and goes on when it is done. A green tick only for what was really tried. What only the person can know, such as "There is no card in this account", gets a gray one and "You said so".
- **If it didn't work:** what came back in plain words, what it probably is, the one thing to try first, and under it what the company said, word for word, to copy.
- **Three more ways at each step:** "Do it for me" where a program can, with what it would do before the press; "Ask an agent"; and "It looks different here", which shows the step in words and without the picture, with the day on which somebody last went through it.
- **"I know how this works"** is there from the first page on: every field on one page, and no steps. Which of the two was used last is how the next walk begins.
- **Stop anywhere,** and go on later, also after a restart. What is half done says so, and is used by nothing until it is done.
- **"Take this connection away"** says what ends and what stays at the company, and has the button to the page where it can be removed there.
- **Where one finds it:** on each page of settings where something isn't connected yet, in `⌘K` as "Set up…", at the place where it is missing ("To see this on your phone, connect it once"), and in the setup of [stage 13](2026-12-27-stage-13-for-everybody.md).

## The keys, and what each one does
| Key | Made by | Where it is | What it does |
|---|---|---|---|
| The Mac's key pair | the Mac, once | the Mac's Keychain | Opens what phones send. Proves that a bundle comes from this Mac |
| A phone's key pair | that phone, when pairing | that phone only, stored so that no program can copy it out | Opens bundles. Proves that a change comes from this phone |
| A second key pair of each, only for signing (ECDSA with P-256) | the Mac once, and each phone when pairing | where the first one is | Signs each piece of mail, and from 9f on what goes to several at once. One that was made for opening can't sign, and with both from the first day nobody has to pair again |
| The pairing secret, 32 random bytes | the Mac, two for each phone | the first in the picture for 5 minutes; the second in the Keychain and on the phone, and in no picture | The first makes the first message trustworthy, and ends when pairing is done. The second is a second proof in every later one |
| Door keys, 32 random bytes | the Mac, two for each phone and one for itself | Keychain and phone; online only their fingerprint (SHA-256) | Let somebody put into and take from a box. They open no text. The one in the picture can only take after the yes, and ends when pairing is done |
| The notice key (called VAPID) | the Mac, once | Keychain | Signs notices for Apple |
| A key for Cloudflare | the owner, on Cloudflare's own page | in the memory of this Mac, from the paste to the last call that needs it. Never saved | Puts the online copy up. It can change every program in that account, so the walk asks for an account with nothing else in it, gives the key a short end, and closes with "Delete the key now" |

- **What the post office goes by stands in the Keychain,** because every program of the owner's can write into the database. Beside the Mac's door key: the address that it is for, the app's address if that is another one, and the fingerprint of the app's files as they were last found right there. Beside a phone's keys: its box, its level, the last mail number, the highest `series`, and its address for notices. Beside all of them: which computer made them. What belongs together is one item, so whoever puts another in its place loses the keys with it. If the database says something else, the lower level and the higher number count, and no other address is ever called.
- **The scheme is HPKE,** a published standard, used as written: `DHKEM(P-256, HKDF-SHA256)`, `HKDF-SHA256`, `AES-256-GCM`. The first message uses its mode PSK, every other one AuthPSK, with a fresh setup for each message. **P-256 and not X25519,** because an X25519 key that can't be copied out came back empty from the phone's storage (WebKit bug 328001). That was repaired on 2026-11-09, but iPhones from iOS 18.4 on are to work, and no release note names the first one with the repair. Neither library has been formally audited; both say so, and both test against the standard's own examples. So do we.
- **Pairing.** The Mac shows two pictures. The first holds only the address: the iPhone's camera opens it, and the owner adds it to the Home Screen. Then the app *there* scans the second, because Safari and the Home Screen app don't share storage. It holds the address, the box, the door key, the Mac's public key and the pairing secret. The phone makes its key pair and sends the public half, sealed. Both screens show the same six digits, taken from that message with HPKE's own export. The owner compares them and presses "Yes, that's my phone" on the Mac. Before that yes, the phone gets nothing. A picture works once and for 5 minutes. **A photo of it is worth nothing afterward:** with the yes the box stays for good and gets a second door, the first may only take from then on, and the Mac sends one sealed message, `Place`, with the second door key and a second secret. The phone answers with a `Place` of its own, sealed with those: its mail number 1. Then the Mac takes the first door away and sends the whole. **Whatever breaks off in between goes on by itself:** before the Mac changes the box, its sealed `Place` and the first door's fingerprint stand beside that phone's keys, and they stay there until the phone's answer has come. Each side does its last step again. **Two phones with one picture:** a hello has a number picked by chance, so neither hides the other. The phone keeps its hello and says the very same one again until `Place` is there (after the yes that door puts nothing any more, and it only goes on asking). What comes with the same keys is no second phone. The hello stays in the box until pairing ends. Then the Mac lets go of it by its mark (`send_again`), never with `taken`: a carrier drops all mail up to that mark, so the phone's mail from 1 on would be gone. If two phones come, or anything that is no hello, the Mac pairs none of them, says that somebody else has the picture, and offers a new one.
- **Cancelling.** The press is noted in the database at once, and a phone counts only if the database and the Keychain both say so. So nothing from it is accepted from that moment, also when the internet is down or the Keychain doesn't answer. Then the Mac seals one last message, "cancelled", and puts it into the Keychain in the place of that phone's keys and its address for notices. The box is emptied down to that message and takes no more mail; without internet, or when the day's allowance is used up, as soon as it can be. If the carrier has no room for it (507), the phone's door is cut down to taking first, and then it goes again. It stays there until the owner takes the phone's line out of the list; that comes with the carrier's own next piece, and until then it goes after 30 days. A line that is taken out stays noted (`forgotten_at`) until the carrier has let go of the box. When the phone reads the message, it clears itself. **Only that sealed message can make it do so:** an empty or unknown box may be a lie or a mistake, so then the phone keeps everything and says "Your Mac doesn't know this phone. Pair it again." Until it reads the message, a lost phone keeps what it had, at most until it is opened after 30 days without a word from the Mac (a setting). No web app can do more. The phone's own lock protects it, and Apple's Find My can erase it. **No keys isn't "canceled":** after a new start without the old Keychain the page says "This Mac has no key for this phone. Pair it again, or take it out of the list."
- **Old and repeated messages.** Each message has an open head with only what the online copy has to know: version, box, direction, number, piece, and whether older ones may go once this is complete. What it is (everything, a change, an answer, a file, "cancelled") is inside, sealed. The head is part of what is sealed, so nobody can change it. A message is opened first and judged then; nothing is done before both. HPKE says itself that it doesn't protect against repeats, so counters do. *Bundles* have a `series`, which begins at each start of the app with the time as its number, and a number `n` in it. The phone takes a higher series only from the first piece of a whole on, and otherwise only the very next number; only "cancelled" counts whatever its number. *Mail* has one counter for the phone's whole life. The Mac takes only the very next number, and tells the phone the last one it took, so a lost one is sent again under the same number. The Mac notes that number in the database first, with the change itself, then in the Keychain, and only after that lets the online copy forget the mail. The higher one counts. So a backup that is put back can't make it take old mail again. The highest `series` stands in the Keychain too. `Place` has series 0 and number 1 both ways, and the phone takes it only as long as it has no series.
- **When something was put back from a backup.** *Numbers mean something else:* question 57 can be another question now. So mail says when the thing that it is about came to be (`born`: the question, the issue, the event). If the database has another time there, nothing is done, and it waits in the inbox with "Do it" and "Leave it". A verdict also names the event that moved the issue into "Needs a check", by its number and time. If another one did so since, both are shown and nothing is accepted. **One rule for what waits on the phone,** whichever side was put back: the phone reads before it sends, and by itself it sends a piece only under the number that it has, or, if it never had one, under the next one above the Mac's. Where a piece's number is at or below the Mac's and there is no answer to it, and for all that was kept when a phone is paired anew, nobody can know whether it was done. Such a piece loses its number and waits with "Do it again" and "Leave it", one by one or all at once. Done again it keeps its `request_id`, so nothing is done twice where the Mac still knows it. *The whole Mac was put back, Keychain too:* the whole and each step carry the newest event, by number and time. If it is older than what the phone had, the phone says "Your Mac was put back to an older state". (Once the Mac has gone on past that event, this can't be seen any more.) If its last mail number is lower, too, than the one it told before, it can't know what it missed, and the phone adds "Pair this phone again". *All was copied to another computer,* and the home wasn't handed over ("Where it runs", Task 19): the new one uses none of those keys, the Mac's door key neither. The page says "Your phones belong to another Mac. Set it up on this Mac, and the other one stops." That is the walk of the first time: it puts up a new door key in the place of the old one, so the old Mac is out and says so, and the phones are paired anew. So there are never two homes. **The Mac opens a box only while pairing,** never because one is missing or closed. A box that the database doesn't know is left alone, and the page offers to take it away.
- **Answers to the phone** are kept until it has said that it has them. Until then they go along with the Mac's number, in each whole and each step. The rule "replies are forgotten after seven days" doesn't hold for them.
- **Age.** Mail is taken however old it is, because it may come from a long trip. Mail written over 30 days ago waits in the inbox with "Do it" and "Leave it". The 30 days are a setting, also "Never".
- **What the online copy can learn:** how many phones there are, when each side is there, their internet addresses, when something passes and in which direction, which message lets older ones go, that a box was closed, at what time Nonlinear was started (`series`), how many pieces of mail a phone has ever sent (`n`), and sizes in steps of 4 KB (texts are filled up with spaces; they aren't compressed, because compressed sizes give hints). From size and moment it can guess that one is everything and another a change. Cloudflare can keep what was deleted for 30 days. **What it can't:** any word, name, number of an issue or kind of change.
- **The one hole that stays.** The phone's app comes from that same address. Whoever takes over the Cloudflare account could put another app there, and that one could read everything on the phone. No web app can close this. We make it hard (two-factor sign-in, no sign-in left on the Mac) and noticeable: every hour, and after a sleep or a start before it does any mail, the Mac fetches the files and their headers and compares them. Right is what this Nonlinear has in it, or what it last found right there. So an update is no alarm, whichever way it was put up. If they differ, it stops sending **and taking**, and says so. What was done from phones since the last good look is listed: first what went to agents, because that can't be taken back, then the rest, with Undo. It is noticed, not prevented, and somebody who gives the Mac the right files and the phone other ones isn't noticed at all. That sentence belongs on the owner's page in Task 15.

## Choices
**Where the bundles lie** (all free, read 2026-12-26; a limit that is reached ends in an error, not a bill)

| Way | Free limits that matter | Verdict |
|---|---|---|
| KV | 1,000 writes a day; other places may see a change a minute later | Out: one write every 86 seconds |
| D1 | 100,000 rows written, 5 million read a day; a row up to 2 MB | Fits. But binary data comes back as a list of numbers, which has to be turned around within the Worker's 10 ms of computing, and it is a second thing to set up |
| **One Durable Object** *(my pick)* | The same row limits, a row up to 8 MB, 1 GB for one object; 100,000 requests and 13,000 GB-s (memory times seconds) a day. Past the rows of a day it doesn't start at all until midnight UTC | One place that does one thing at a time, so "works once" is simple. Nothing to set up besides the program. Stages 5, 6 and 10 can keep a line open to it |

- **A bundle for each phone, or one for all with a shared key?** Shared halves the writing with two phones, but cancelling one means a new key for the others. *My pick:* one for each phone. How many phones there are is up to the owner: the page says how much of a day each one takes, and with many the steps come more slowly.
- **How the Mac hears of mail:** asking every 5 or 15 seconds, or an open line (WebSocket). The line is instant and needs far fewer requests, but also another library and care when it breaks. *My pick:* asking. The chat of stage 6 is the time for the line.
- **Who sends notices?** The online copy could, but would then hold the phone's notice address and the signing key. *My pick:* the Mac. While it sleeps, nothing happens that needs a notice.

**How the Mac knows that it is the owner's phone**

| Way | What it proves | Verdict |
|---|---|---|
| Cloudflare's sign-in in front of the page (Access) | That somebody can read the owner's e-mail | Out: its setup asks for payment details, and Cloudflare would decide who gets in |
| A passkey with Face ID | That the owner is there. But Apple copies passkeys to all devices of an Apple Account | Out as the key of a phone: canceling one phone wouldn't cancel it. Possible later as a second question before something big |
| A short code that is typed | That somebody saw the Mac's screen | Out: too short to carry a key |
| **A picture on the Mac's screen, a key that the phone makes itself and nobody can copy out, and the same six digits on both** *(my pick)* | That this one phone stood before this Mac, and that the owner said yes to it | One key for each phone, so each can be canceled by itself |

Who holds the unlocked phone is the owner, as far as Nonlinear can tell. The phone's own lock is what protects against that.

**A day against the limits,** two phones, each looked at 4 hours at the same time, something changing all day:

| | Used | Limit | Share |
|---|---|---|---|
| Requests (Worker, and the same again for the object) | Mac 4,800 + 2,880; phones 2 × 2,880: **13,440** | 100,000 | 13% |
| Rows written (each step once in, once out; the Mac's "still here" once a minute) | 2 × 4,080 × 2 + 1,440: **17,760** | 100,000 | 18% |
| Rows read, if every request reads 10 | **134,400** | 5,000,000 | 3% |
| Time awake, if it never slept | 86,400 s × 0.128 GB: **11,059 GB-s** | 13,000 | 85%, the most possible with one object |
| Stored | under 40 MB | 5 GB | 1% |

Files of the app itself are free and not counted. Three phones looked at around the clock would pass the rows (103,680), so the Mac counts its own use, and sends more slowly by the share that was chosen in [Where it runs](2026-12-27-where-it-runs.md), at first half. The time awake doesn't grow with the phones: one object serves them all, and 85% is that object never sleeping for a whole day. It will be far less: an object that is idle and could sleep isn't counted. The limits belong to the whole Cloudflare account, not to our program.

## What it won't do
Promise sending in the background: we found no page of Apple's or WebKit's that offers it to web apps, so changes go when the app is open. Work without having been opened once with internet. Take back a notice that is already on the phone. Empty a canceled phone from afar: it clears itself when Nonlinear is next opened on it with internet. Keep a stranger from using up the day's allowance if they learn the address: that costs nothing, but the phone gets nothing new until midnight UTC, and both screens say so. Send photos from the phone, or show rooms.

**Not at first:** let the phone empty the trash, or touch crew, accounts, hooks, backups, folders or other phones. That is a level that the owner can give it, see below.

## What can be set

The first choice is in bold. Rights and money are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| What this phone may do | Answer and comment / **The daily work** / Also allow and start agents / Everything I can do on the Mac | At each level: "Whoever has your unlocked phone, or gets into the account that your phone's app comes from, can speak to your agents as you." At the last two also: "They can start programs on this Mac." | At each phone, in sight, chosen on the Mac in the window that the app draws itself. Tasks 7 and 8. The third is built with 12b (its Task 15), and a terminal on the phone would be a task of its own |
| Notices say | **Who and what** / Also the title / Only that something waits | "It stands on your phone while it is locked." | Phones, folded. Task 12 |
| How much goes along | **All open work** / Questions and titles only. The numbers beside it: comments of an issue (20, or all), days for finished ones (14, or "Always"), days of "While you were away" (30, or "Always"), lines of the inbox (200, or all), from where a text is cut (4 KB, or never), a file that can be fetched (6 MB, or any), all together (6 MB, or no end) | "A lost phone holds more, and each step is bigger." | Phones; the numbers folded. Task 7 |
| Notices while I use Nonlinear on the Mac | **What is still unread after 2 minutes** / another number / At once / None | "Your phone rings beside you." | Phones, folded. Task 12 |
| Several notices in one minute | **From five on as one** / another number / Always each by itself | "Your phone can ring all night." | Phones, folded. Task 12 |
| How late a notice may still come | **1 day** / another number / As long as Apple keeps it (30 days) | "It may be about something old." | Phones, folded. Task 12 |
| "While you were away" shows | **After an hour** / another number / Always / Never | "You have to look for it yourself." | Inbox, folded. Tasks 10 and 11 |
| What I wrote on the phone long ago asks once more | **After 30 days** / another number / Never | "It may not fit any more." | Phones, folded. Task 7 |
| When this phone hears nothing from your Mac | **After 30 days it clears its copy, and keeps what waits to be sent** / another number / Never | "A lost phone keeps your texts for ever." | On the phone, folded. Task 9 |
| How long an answer waits, so that I can take it back | **5 seconds** / another number / Not at all | "Then it can't be taken back." | On the phone. Task 9 |
| How your phone gets here, how much of a free plan Nonlinear may use, Free or Paid | | | [Where it runs](2026-12-27-where-it-runs.md), "What can be set" |

**Not in the table, because nobody would want to choose it:** how often both sides ask, send and try again, when a new whole takes the place of many steps, the look at the app's files each hour, and how long one call may take. They only decide how soon something is there, and follow the share of the allowance. The five minutes of a picture, the ten of an unpaired box and the word after 1,000 strangers keep strangers out.

**How the third level works, made in 12b's Task 15.** `PhoneOp` gets three entries that need `AlsoStart`: `Allow` (one permission that an agent asks for), `SayYes` (a goal's plan, with its seal) and `GoOn`. The Mac looks at this phone's level and then calls what the pane calls. These three are the only entries in all lists of actions that start something or go on with it, and the tests of stages 6, 11 and 12 that go through those lists name them. "Wake it" of stage 5 comes with them.

**What the Mac confirms in a window of its own** (adding a key or an account, money, giving a right) can't be shown on a phone in a way that a page couldn't fake. So there it says "Press this on your Mac", at every level.

# What only the owner can decide
**Decided on 2026-12-26, with the drawings:** an answer waits five seconds and can be taken back; the locked screen says who and why, never a word of an issue; Search and New issue are at the bottom; Inbox has a tab, and Rooms get theirs in stage 5; the phone looks like the Mac unless something else is chosen on it. Still open:

1. **The yes to go live (Task 15).** Asked at the very end, with the results of the attack on one page. *If you say nothing, it never goes online;* the inbox with its summary, following and quiet hours work on the Mac all the same.
2. **An empty test page on the internet, in the first week (Task 3).** The questions about your iPhone (camera, notices, does it keep its key for weeks) can't be answered on the Mac, because an iPhone allows those things only on a secure address. The page holds no data and has no door. *I recommend yes: the weeks only count from the day it is there. If you say nothing,* those answers come on the live day, and pairing may have to be rebuilt then.
3. **Which Cloudflare account.** *I recommend one on the free plan, with nothing else running in it and no card on file.* Everything in an account shares the same limits. Without a card nothing can be billed, not even by mistake: since November 2026 a program that is signed in can switch an account with a card to a paid plan. Making an account is yours to do. *If you say nothing, nothing goes online.*
4. **How much text goes along.** It is a choice on the page Phones, as drawn, so you can change it any day: all open work (*recommended:* without it you can't judge a question on the phone), or questions and titles only, which leaves less on a lost phone. *If you say nothing, it begins with all open work.*
5. ~~What the phone may do.~~ **Answered on 2026-12-27:** a setting at each phone with four levels. It begins with the daily work: answer, comment, create, change, accept a check, end a claim, move to the trash. "Everything I can do on the Mac" also has the trash, phones, crew, hooks, accounts, backups and folders, but for what the Mac confirms in a window of its own.
6. **An answer when you leave the app within the five seconds.** *I recommend that it is sent then.* The other way is that it waits until you open the app again, and an agent may wait for hours. *If you say nothing: it is sent.*
7. ~~A phone that has heard nothing from your Mac for a long time.~~ **Decided on 2026-12-28 for the beginning:** opened after 30 days without a word, it clears its copy and keeps what you haven't sent yet, because a lost phone that is never online again would keep your texts for ever. Another number, or "Never", is a setting. It goes by the phone's own clock, so it is a help and not a wall.

# The build plan
## Global Constraints
The constraints of the 1a and 1b plans hold, with these additions:

- **Nothing leaves this Mac before Task 15,** except the empty page and the test notices of Task 3, after their own yes. A debug or test build refuses any online address that isn't `127.0.0.1`. The stand-in for Cloudflare is `wrangler dev --local`.
- **No Cloudflare sign-in is read, copied or stored by us.** *(Decided by the owner on 2026-12-27: "And yes Nonlinear definitely can!")* There are two ways. The first: the owner makes a key at Cloudflare for this one use and pastes it into a field that the app itself draws. It is in memory until the last call that needs it, and is saved nowhere. The other, beside it: the owner signs in with Cloudflare's own tool in Terminal, puts the program up, and signs out. Then Nonlinear sees no key at all.
- **One part for every guided way** (Task 10b). No page of ours explains by itself how something gets connected.
- **The account, the address and the box names** are in no file of the repository. `scripts/check-names.sh` refuses any `*.workers.dev` address, because it runs on GitHub too (`check-private.sh` skips itself where there is no private list), and looks through `online/` as well as `crates/` and `web/`.
- **Keys** are never in the database, a log, a backup or an address. They are in the Keychain, and for tests in memory. `crates/server/src/safe.rs` does that already, so nothing of its kind is built here. `crates/server/src/keyring.rs` is something else, the agents' keys.
- **The online program knows no rules, writes no log, and calls nobody.** `observability.enabled`, `preview_urls`, `send_metrics` and `dependencies_instrumentation.enabled` are `false`, each written out, because each is on, or can be, when it is left out.
- **The phone's list of allowed actions is a type,** `PhoneOp`. What isn't in it can't be asked for, and each entry says from which level on it counts.
- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists. A time is an `Option`, and `None` means "Never" or "Always".
- **iOS 18.4 or newer** (Declarative Web Push). Playwright's WebKit and the Simulator for tests, the owner's iPhone for proof.
- Pinned, read on 2026-12-26: hpke `0.15.3` (MIT/Apache-2.0; features `aes`, `nistp`, `alloc`, `getrandom` only), web-push-native `0.6` (MIT/Apache-2.0), and for the signatures the feature `ecdsa` of p256 `0.14`, which `hpke` brings along: that adds the package `ecdsa` `0.17` (Apache-2.0/MIT); @hpke/core `1.10.1` (MIT), idb `8.0` (ISC), qr `0.7` (MIT/Apache-2.0), vite-plugin-pwa `2.0` (MIT). Tools: wrangler `4.177` (MIT/Apache-2.0), @cloudflare/vitest-plugin `1.13` (MIT; takes vitest 5, which `web/` has). Looked up again in the evening: all are the newest. `web-push-native` brings `jwt-simple`, and that brings `superboring`: run `cargo deny check` before anything is built on it.
- `ureq` gets TLS from the Mac itself: feature `native-tls-no-default`, with `RootCerts::PlatformVerifier` set on the agent. Its usual features bring a list under CDLA-Permissive-2.0, which `deny.toml` doesn't allow. ureq calls this feature unstable, so pin `=3.6.1`, the version in the lock file from then on. `Cargo.toml` says beside `ureq` that it only ever talks to this Mac: that comment changes too, and `non` keeps going without TLS.
- `online/` has its own lock file and licence check. Wrangler's simulator brings `sharp`, and that brings libvips (LGPL-3.0). It is loaded only for pictures, so `overrides` puts an empty package of ours in its place.

## Review Focus
1. **A phone in the wrong hands.** Cancelled means cancelled: at once, offline, and after an old backup. Pinned in Tasks 7 and 8.
2. **The online copy lies:** it repeats, leaves out, swaps, mixes up boxes, sends yesterday's whole. The phone and the Mac notice each one. Pinned in Tasks 5 and 13.
3. **A change is lost or done twice** between a break, a restart and a restored backup. Pinned in Tasks 7 and 13.
4. **An agent's or a stranger's text on the phone** tries to become a program. Pinned in Tasks 9 and 14.
5. **The allowance runs out,** by us or by a stranger. It is said in plain words, with the time it ends, and nothing is lost. Pinned in Tasks 6 and 8.
6. **A key gets out of a walk:** into a chat, a log, what is kept of a half-done walk, or the text that somebody copies for help. Pinned in Tasks 10b, 10c and 14.

## File Structure
```
docs/security/phone.md          the threat model (Task 2) and what the attack found (Task 14)
docs/notes/                     phone-trial.md, stage-2-results.md
crates/wire/                    src/phone.rs; fixtures/{sealed,order}.json: the same examples for Rust and web
crates/wire/                    src/walk.rs; walks/{phone,cloudflare,cloudflare-terminal}.json: the steps, as data
crates/core/src/                follow.rs away.rs quiet.rs phone_copy.rs phone_mail.rs devices.rs
crates/core/src/migrations/     the next free number: phone.sql
crates/server/src/phone/        seal.rs order.rs post.rs pair.rs push.rs watch.rs
crates/server/src/walks/        mod.rs (looks, does, asks, takes away)  phone.rs  cloudflare.rs
online/                         the program at Cloudflare: wrangler.jsonc _headers src/{worker,boxes}.ts test/
web/phone.html                  the second entry of the same web project, built into web/dist-phone/, never into web/dist/
web/src/phone/                  keys.ts seal.ts order.ts copy.ts outbox.ts carrier.ts sw.ts screens/
web/src/screens/preferences/phones/   on the Mac
web/src/walk/                   Walk.tsx Before.tsx Step.tsx Failed.tsx Done.tsx OnePage.tsx ConnectHere.tsx, pictures/
web/tests/phone/                Playwright: phone, online copy and Mac together
```

## What can run side by side
```
1 drawings ───────────────────────────────┬───────────┐
2 threat model ─┬─ 5 sealing ─┬─ 6 online ─┤           │
3 trials ───────┘             ├─ 8 post ───┤           ▼
4 follow, quiet, away ─ 7 copy and mail ───┴─ 9 base ─ 10 screens ─┬─ 13 prove ─ 14 attack ─ 15 the yes
          └─ 11 on the Mac (after 8, 10b)     8 ─ 12 notices ──────┤
10b the part for a walk ─ 10d AI accounts, GitHub
          └─ 10c phone, Cloudflare (after 8, 10, 11, 12, and `put_up.rs`) ─┘
```

At once from the start: 2, 3 and what is left of 1. Task 4 begins when Task 12 of 1b (the table `inbox`) is in main, 9 when its Task 8 (the store) is, 7 when its Tasks 5 and 12 are. 10b can begin as soon as 1b's screens and Task 1 of stage 13 are in, long before the rest. Its "Ask an agent" needs 12a. After 5: 6 and 7 at once; 8 begins beside them with made-up bundles and ends after both. Only one open task at a time may change `phone.sql`: 4, then 7.

### Task 1: Read, then draw what isn't drawn
**Files:** Modify: this plan, `docs/mockups/phone.py`, `docs/mockups/build.py`, `docs/mockups/project/`

**Done on 2026-12-26:** 33 drawings, and the owner's yes to all of them. **Left:** Step 1 once more when 1b is finished, and the drawings that Step 2 names.

- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Above all the names from 1b: `IssueRow`, `Changes`, `Change`, `CoreError::Changed`, the table `inbox`, `call()` and the store in `web/src/store/`.
- [ ] **Step 2: Draw what is left:** from the threat model: `PhonesCancel` once more, with what came from that phone, and with the 30 days (it says now that nothing can clear a phone that stays offline); the sentence at each level; mail that waits with "Do it" and "Leave it", and on the phone with "Do it again"; "Pair this phone again", with why: the Mac was put back, it is another Mac, or it has no key any more; on the Mac "Set it up on this Mac"; "Is it in the place of this one?"; an accept that came too late. And: Crew on the phone; an answer that an agent passed on, with "That's not what I said"; "The free allowance is used up until 7 PM" on the phone; pasting the code; a camera that was refused; "Your Mac doesn't know this phone. Pair it again"; a film or file that is only on the Mac; a second look of six of the screens at 320 × 568. On the Mac, 1440 × 900: the bell on an issue and on a project, with its three levels; quiet hours; a phone in the list when the allowance is used up, and when the files online aren't ours. **For the walks,** with Cloudflare as the example, light and dark, 1440 × 900 and 960 × 640: `WalkBefore`, `Walk` (one step), `WalkFailed`, `WalkDone`, `WalkOneSheet` ("I know how this works"), and `WalkAsk` (the chat beside a step). `PhonesAdd`, `PhonesPair` and `PhonesSame`, which have their yes, are the inside of the phone's steps and stay as they are.
- [ ] **Step 3 (owner):** Say yes to them, in groups. A screen is built after its own yes. **Commit:** `git commit -m "docs: draw the phone's missing screens"`

### Task 2: The threat model
**Files:** Create: `docs/security/phone.md`

- [x] **Step 1: Write it, two pages, before any code of Tasks 5 to 12.** For each: what they want, what stops them, what stays possible, and the test that shows it. Who: a stranger with the address; a stranger who uses up the allowance; somebody who photographs the screen while pairing; somebody with the phone, locked and unlocked; Cloudflare, or whoever reads its stored data; whoever takes over the Cloudflare account; whoever controls the phone's network; Apple; an agent on this Mac, which runs as the owner and can see the owner's files; text in an issue that wants to be a program; a broken or hostile package. End with a list of what is left over, in plain sentences for the owner; they go word for word into Task 15.
- [ ] **Step 2:** A second agent, of another model family, reads only this file and the short design, and names what is missing. Each point is answered in the file. **Commit:** `git commit -m "docs: write down who could attack the phone and how"`

### Task 3: Trials
**Files:** Create: `docs/notes/phone-trial.md`. Trial code goes in the scratch folder and isn't committed

- [ ] **Step 1: On this Mac,** without internet: the first four questions. Write down what happened for each.
- [ ] **Step 2 (owner): yes or no to the empty page,** and to test notices from the Mac to Apple. It is static: no program, no database, made-up words only. The owner puts it up in Terminal, because the guided way isn't built by then, and an agent reads along: the lines of Task 15, Step 4 from `unset` to `npx wrangler whoami`, with the same two looks at how the sign-in is kept; then `npx wrangler deploy` in the folder of this page, whose own settings file names nothing but the page; then `npx wrangler logout`. It needs no value from Nonlinear and nothing of Task 6 or 8. After the trial the page is taken down on Cloudflare's own page.
- [ ] **Step 3: On the owner's iPhone,** from the Home Screen: the rest, which Apple and WebKit don't document, or where reports contradict them.

| Question | If it doesn't work |
|---|---|
| Do `hpke` and `@hpke/core` open each other's messages in modes PSK and AuthPSK, and match the standard's examples? | libsodium on both sides, after reading its documentation |
| Does `wrangler dev --local` run without an account, keep its data over a restart, and start without `sharp`? | An exception for one tool that never ships: the owner is asked |
| How many rows does one insert and one delete count in a table `WITHOUT ROWID` (`rowsWritten`)? | Correct the table above, then the pace |
| In the Simulator, from `http://localhost`: Home Screen, service worker, a P-256 key that can't be copied out kept in IndexedDB, start without internet, restart | Only Playwright and the real iPhone |
| Does the camera scan our picture from the Mac's screen? (WebKit has three open reports: 282327, it doesn't start; 327237, it asks anew at each start, reported for iOS 26 and 27; 332895, it refuses at once after a link was opened) | Take a photo and read that; else paste the code, copied on the Mac, with Apple's Universal Clipboard |
| Are both keys and 6 MB of data still there after a restart, an iOS update, and after 7, 14 and 30 days? Does `persist()` say yes? | Pair again with one scan. Unsent changes would be gone, so the app always shows how many still wait |
| Put a backup of the iPhone back, on it and on another one: are keys, data and what waited there? Does "Clear History and Website Data" reach the app? | Nothing: numbers and names of mail hold either way. The words on the phone say what is so |
| Does the app from the Home Screen hand a PDF to the iPhone (`navigator.share` with a file), and does it open outside of the app? | A PDF stays on the Mac, and the phone says so |
| Does a notice from the Mac arrive with the app closed, open the right place, and set the number? | Number and list when opened |
| Can "Require Face ID" be put on a Home Screen web app? (Apple's guide says it of apps, and nothing about web apps) | The settings say that the phone's own lock is the protection |
| Does the Mac ask for the Keychain again after each update of an app that is signed with `-`? (The trial of 1b left that open, and nobody has read it anywhere) | One question after an update, with words before it that say why. Until it is answered yes, phones wait. They are never taken for canceled |
| Can another program of the owner's read one of our items in the Keychain without a question? And put another in its place? | Read: the owner's page says that every program on this Mac can get at the phones' keys. Replaced: nothing is given away, and the phones are paired again |
| How long does the app go on after it is left, with a send under way? Is there a `SyncManager` after all? | "Sent" only after the online copy has said so |
| Are the files served byte for byte, and does the page answer our Rust program? (Cloudflare's check on these addresses can't be switched off. It refuses some usual names of libraries with error 1010, and its page recommends a User-Agent that names the program) | Compare only the scripts. The User-Agent is `Nonlinear/<version>` with the public repository's address, from the first request on |

The 14 and 30 days follow later. **Commit:** `git commit -m "docs: record what the phone trials showed"`

### Task 4: Core: following, what matters, quiet hours, while you were away
**Files:** Create: `crates/core/src/{follow,away,quiet}.rs`, `phone.sql`. Modify: `inbox.rs`. Test: `crates/core/tests/{follow,away,quiet}.rs`. **Interfaces — Produces:** table `follows(whose, what, id, level, PRIMARY KEY(whose, what, id))`, with an issue's number in the database, because its ID changes with its team; `whose` is written as an author is, and so it stands at the mark "looked until here" and at quiet hours too: the owner, until 9f brings more people;
```rust
pub enum Followed { Issue(String), Project(i64) }      pub enum Follow { Everything, NeedsMe, Nothing }
pub enum Side { Matters, Rest }                         // InboxKind gets Commented, Added, Canceled
pub enum AwayGroup { MayNeedALook, WentWell }          // as in the drawing of the Mac's Inbox; `AwayKind::group` decides
pub struct AwayLine { pub event: i64, pub at: Ms, pub kind: AwayKind, pub issue: Option<String>, pub title: String, pub by: String, pub project: Option<i64> }
pub enum AwayKind { Finished, Merged, GotStuck, Asked, Answered, Added, Learned, LostItsAgent, SentBack, WentWrong }
pub struct Quiet { pub on: bool, pub from: String, pub to: String, pub zone: String }   // "22:00", "07:00", "Europe/Paris"
Store::follow(&self, ctx: &Ctx, what: &Followed, level: Follow) -> Result<(), CoreError>
Store::away(&self, since: i64, limit: u32) -> Result<Vec<AwayLine>, CoreError>
Store::saw_away(&self, ctx: &Ctx, up_to: i64) -> Result<(), CoreError>     // one mark for all of the owner's devices
pub fn quiet_until(quiet: &Quiet, now: Ms) -> Option<Ms>
```
- [ ] **Step 1: Write the failing tests:**
```rust
what_the_owner_made_owns_or_wrote_on_is_followed()   everything_tells_of_each_comment_finish_and_new_issue()
nothing_never_hides_a_question()                     // Asked, NeedsYourCheck and FromNonlinear always come through
an_issues_own_level_goes_before_its_projects()       urgent_issues_and_what_needs_the_owner_matter()   // `inbox.matters` can change each kind
away_leaves_out_the_owners_own_doing_and_signs_of_life()   away_starts_where_the_owner_last_looked_on_any_device()
an_issue_finished_and_reopened_is_told_as_it_is_now()      quiet_hours_over_midnight_and_over_a_clock_change()  // both nights of the year; also a zone that isn't the Mac's
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 10 passed (the tenth: `each_kind_has_a_group`, the same for the Mac and the phone). Quiet hours only hold back notices, never inbox lines; pairing offers them, with 22:00 to 7:00 filled in. They are for the phone: the Mac's own notices go on following the Mac's Focus, as in 1b. **Commit:** `git commit -m "core: follow issues and projects, keep quiet hours, tell what happened meanwhile"`

### Task 5: Sealing and order, on both sides
**Files:** Create: `crates/wire/src/phone.rs`, `crates/wire/fixtures/{sealed,order}.json`, `crates/server/src/phone/{seal,order}.rs`, `web/src/phone/{seal,order}.ts`. Test: beside each. **Interfaces — Produces:**
```rust
pub struct Head { pub v: u8, pub mailbox: String, pub way: Way, pub series: i64, pub n: u64, pub piece: (u16, u16), pub fresh: bool }   // mail: series 0, from 1 on. A hello: series 0 and a number by chance. fresh: older ones may go once the last piece is there
pub enum Way { ToPhone, ToMac, ToAll }     pub enum Kind { Hello, Place, Whole, Step, Mail, File, Cancelled }   // Kind is the first byte of the sealed text, never in the head. Place: the second door key and secret after the yes, and the phone's "I have them"
pub struct Frame(pub Vec<u8>);      // 2 bytes: length of the head | the head as JSON | HPKE's enc, 65 bytes | sealed text | in mail 64 bytes more: the phone's signature over all before it, as RFC 9180, 9.1.1 names it
pub struct Pair { pub mine: PrivateKey, pub theirs: PublicKey, pub my_sign: SigningKey, pub their_sign: VerifyingKey, pub secret: [u8; 32], pub mailbox: String }
pub fn seal(pair: &Pair, head: &Head, kind: Kind, text: &[u8]) -> Result<Frame, SealError>
pub fn open(pair: &Pair, frame: &Frame, way: Way) -> Result<(Head, Kind, Vec<u8>), SealError>
pub fn seal_hello(..), open_hello(..)      // mode PSK, for a box that isn't paired yet, and only there; both also give the six digits, from Export("nonlinear check", 4)
pub enum SealError { NotForUs, OtherVersion(u8), Damaged }     pub enum Verdict { Take, SeenBefore, Gap, OldSeries }
Order::judge(&self, head: &Head, kind: Kind) -> Verdict        // after opening; pure; the same table in Rust and web. `Place`: series 0, number 1, and to the phone only before its first whole
```
`info` is `nonlinear phone 1`, `psk_id` is the box, `aad` is the head exactly as it was sent, never built again. The hello carries both public halves of the phone, and the picture both of the Mac. `ToAll` is for the logs of 9f: it stands in `sealed.json`, and `Order` refuses it for a box. Why it is there from the first day: "Where it runs", Task 1, Step 5. If this task is merged before those three are in, `v` goes up.

- [ ] **Step 1: Write the failing tests** (Rust, and the same names in the web):
```rust
the_standards_own_examples_come_out_right()       // our very suite, modes PSK and AuthPSK, from the standard's full list of test vectors
rust_opens_what_the_web_sealed_and_back()         // sealed.json, 40 examples, 0 bytes to 512 KB
one_changed_bit_anywhere_is_refused()             a_frame_for_another_phone_or_the_other_way_is_refused()
the_right_key_with_the_wrong_secret_is_refused()  sizes_come_in_steps_of_4_kb()   a_refusal_says_nothing_about_why()
every_order_case_has_its_verdict()                // order.json, bundles and mail: next, again, gap, old and higher series, pieces of a whole, `Place` first and too late
the_open_head_says_only_what_it_must()            // each kind sealed once: apart from numbers, pieces and `fresh`, the heads are the same
the_phones_key_cant_be_copied_out()               // exportKey fails; the key works after a reload
mail_without_the_phones_signature_is_refused()    // also when it is sealed with the right keys and secret
the_same_text_sealed_twice_has_another_key()      // `enc` and the sealed text differ, also after everything was put back
```
- [ ] **Step 2: Run them** (they fail), **implement, run again.** Expected: 12 passed on each side. Nothing of our own besides the head, the filling up and the counter. The web side always hands over whole key pairs: given the private key alone, `@hpke/core` works out the public one from it, which a key that can't be copied out may not allow. **Commit:** `git commit -m "wire, server, web: seal messages between the Mac and a phone"`

### Task 6: The online copy
**Files:** Create: `online/`. Modify: `.github/workflows/ci.yml` (job `online`), `scripts/check-names.sh`. Test: `online/test/{boxes,door}.test.ts`. **Interfaces — Produces:**
```
boxes(place TEXT PRIMARY KEY, doors BLOB, until INTEGER, closed INTEGER, app_at TEXT, taken_series INTEGER, taken_n INTEGER, fresh_series INTEGER, fresh_n INTEGER) WITHOUT ROWID
frames(place, way, series, n, fresh, bytes BLOB, at, PRIMARY KEY(place, way, series, n)) WITHOUT ROWID
GET    /v1/about                          home or door: parts and limits, counts for the home only
PUT    /v1/place/{place}                  home: { kind: "box", doors, until, app_at }
DELETE /v1/place/{place}                  home: empties it, leaves one last frame if there is one
POST   /v1/exchange                       home: frames, taken, send_again. Back: mail, looking, strangers, not_taken, more, now
GET    /v1/place/{place}/after/{series}/{n}   phone: frames, more, now and home_at. ?looking= and ?wait=
POST   /v1/place/{place}                  phone: one frame to the home
```
Follow [carry/1](../../carrier.md) for the calls, doors, limits and headers. Keep the fingerprints and permissions of all doors at each place. Answer the phone's page at `app_at` as the carrier page says.

When mail fills a box behind a gap, the Mac puts those exact marks in `send_again` in the exchange. The box lets them go without moving `taken`. The phone keeps and sends again every piece the Mac hasn't confirmed inside a sealed message, beginning with the missing one. While online, it waits 15 seconds between tries, even after "new" or "before", and after a 429 it waits for the end that was named, but never more than an hour: a carrier can name any end.

Every answer to a carrier call has the headers `nonlinear: 1` and `cache-control: no-store`. `run_worker_first` is `["/v1/*"]`, so the app's files never count. The Mac's door is a secret given when it is put up, `MAC_DOOR`, as a hash, so there is no moment when the first caller becomes the owner. `wrangler.jsonc` names it under `secrets.required`, so the program can't be put up without it. The Worker refuses whatever can't be right by its shape alone, before it wakes the object.

- [ ] **Step 1: Write the failing tests** with `@cloudflare/vitest-plugin`: without a key, with a wrong one, with another box's key: the same 404, and no frame is read; a phone can't use the Mac's addresses; a frame over `piece` (614,400 bytes at first), a head that doesn't fit its box, more bytes of mail in one box than `waiting` allows (6,291,456 at first): refused, so that a stolen phone can't use up the rows of a day; a whole marked `fresh` takes the older frames to the phone away only once all its pieces are there and marked `fresh`; nothing that this program stores, answers or could write down tells an answer from a file or a "cancelled"; mail stays until the Mac names it in `taken` or `send_again`, also for a year; an unpaired box is gone after 10 minutes (the picture's five, and time for what was sent in the last one); a closed box takes no mail, gives only its last frame, and goes when `carry/1` says (after 30 days; from the carrier's own next piece on only at its end, or when the Mac takes it away); 50 mails and 50 exchanges at once lose none; a day of the busy pattern counts at most the rows in the table above; who is looking costs no row, and neither does a stranger who is refused; headers of the app's files: the policy of 1b and `manifest-src 'self'`, `nosniff`, `no-referrer`, `noindex`, `Permissions-Policy` with the camera for ourselves only; nothing in `src/` calls another address or uses `console`.
- [ ] **Step 2: Run them** (`npm test` in `online/`; they fail), **implement** in under 300 lines with no library that ships, **run again.** Expected: all pass. **Commit:** `git commit -m "online: add the small program that passes sealed bundles"`

### Task 7: Core: what the phone gets, and what it asks for
**Files:** Create: `crates/core/src/{devices,phone_copy,phone_mail}.rs`. Modify: `phone.sql`, `crates/wire/src/phone.rs`, `events.rs`, `asks.rs`. Test: `crates/core/tests/{phone_copy,phone_mail}.rs`. **Interfaces — Produces:** tables `devices(id, name, mailbox UNIQUE, public_key, sign_key, may, paired_at, cancelled_at, forgotten_at, series, mail_n, zone)` and `phone_answers(device_id, n, request_id, answer, PRIMARY KEY(device_id, n))`; a column `events.device_id`, which the trigger `events_no_update` has to name too; `Ctx.mail: Option<MailNo { device: i64, n: u64 }>`; the history says "you, on your iPhone".
```rust
pub enum PhoneOp { Answer { ask: i64, answer: String }, NotWhatISaid { ask: i64 }, Comment { issue: String, body: String },
  Edit { issue: String, changes: Vec<Change> }, Create { issue: NewIssue },
  Check { issue: String, moved: Option<(i64, Ms)>, had: Option<Had>, pass: bool, text: String },     // moved: number and time of the last event that gave the issue another status (`MOVED` in `pull_moves.rs`). `done`, a merged pull request and a move by hand all write one; a `resolution` comes only with the first
  MarkDone { issue: String, had: Option<Had>, text: String }, EndClaim { issue: String, had: Option<Had> }, Trash { issue: String, had: Option<Had> }, PutBack { issue: String },
  Undo { event: i64 }, Read { lines: Vec<i64> }, Follow { what: Followed, level: Follow }, SawAway { up_to: i64 },
  Quiet(Quiet), Notices { address: Option<PushAddress> }, Want(Want) }          // Want: a cut text, or one file
pub enum PhoneMay { AnswerAndComment, DailyWork, AlsoStart, Everything }     impl PhoneOp { pub fn needs(&self) -> PhoneMay }     // a match without "else". At `Everything` also `Owner(OwnerOp)`, what the window may ask for; `AlsoStart` has no entry before 12b
pub struct Mail { pub request_id: Uuid, pub written_at: Ms, pub got: u64, pub born: Option<Ms>, pub about: String, pub zone: String, pub op: PhoneOp }     // born: when the question, issue or event came to be. about: its words, as they stood on the phone. Both as they were when it was written, not when it is sent
pub enum MailAnswer { Done, AsComment, Changed { field: Field, now: Value }, Refused { message: String }, Waits }
Store::phone_whole(&self, device: i64, max: usize) -> Result<Whole, CoreError>            // both say the Mac's mail number, the answers up to it, and the newest event with its time
Store::phone_step(&self, device: i64, since: i64) -> Result<Option<Step>, CoreError>      // None: send a whole
Store::take_mail(&self, device: i64, noted: u64, head: &Head, mail: &Mail) -> Result<MailAnswer, CoreError>
```
- [ ] **Step 1: Write the failing tests:**
```rust
a_whole_and_its_steps_give_the_same_as_a_fresh_whole()     // proptest, 300 random changes
a_whole_says_what_moved_each_issue_to_its_check()          // for `moved`, also with "Questions and titles only"
a_whole_is_never_over_its_limit()                          // 5,000 issues with long texts: questions first, then newest; says what it left out
the_phone_can_do_what_is_on_its_list_and_nothing_else()    // each PhoneOp once; `Edit` knows only issues, so below `Everything` crew, teams and statuses can't even be named. What Nonlinear itself says about phones and the online copy is closed on the Mac only
each_phone_has_its_own_level()                             // every PhoneOp at every level, two phones with different ones; `DailyWork` after pairing; only the Mac changes it; an old backup gives back no higher one. `Quiet` from a phone counts for that phone only, and it and `Follow` begin with `DailyWork`
mail_taken_once_is_never_taken_again()                     // same number, same id, after 8 days, after a restart
mail_and_its_effect_are_one_change()                       // 200 hard stops: never half
an_answer_is_kept_until_the_phone_has_it()                 an_answer_to_a_closed_question_becomes_a_comment()
a_comment_on_an_issue_in_the_trash_goes_in_and_says_so()   an_edit_of_something_that_moved_on_brings_both_values()
mail_older_than_30_days_waits_for_a_yes()                  no_key_path_or_account_is_in_a_whole()
mail_sent_while_the_mac_was_off_is_taken_at_its_next_start()   // over any number of restarts
old_mail_does_nothing_after_a_backup_is_put_back()         // `noted`, from the Keychain, is higher than the database
a_cancelled_phone_stays_cancelled_after_a_backup_is_put_back()   // no key, whatever the table says
mail_refused_or_answered_before_is_noted_too()             a_full_disk_is_no_refusal()     // nothing is noted, and the mail comes again
questions_and_titles_only_leaves_the_rest_out()
mail_about_another_thing_with_the_same_number_waits()      // `born`, after a backup was put back, by the app or by hand
an_accept_from_before_a_new_done_does_nothing()            // `moved`: sent back and finished anew since. Both are shown
an_accept_from_before_a_merge_does_nothing()               an_accept_from_before_a_move_by_hand_does_nothing()     // these two write no `resolution`
a_newer_claim_stays()                                      // `had`: hours later another agent has the issue
a_phone_that_was_put_back_does_nothing_twice()             // a new number with an old request_id, also after 8 days: "done", and not a refusal
want_gives_only_what_belongs_to_an_issue_that_this_phone_has()   // not from the trash, no old one by a guessed number, and with "Questions and titles only" nothing more
an_agent_reads_that_it_came_from_a_phone()   // "the owner, from the iPhone", in the brief and in what is passed on
undo_from_the_phone_touches_issues_only()                  /* below `Everything`: not projects, labels, statuses, teams, crew, or what agents learned */  what_changes_without_an_event_reaches_the_phone_too()   // "last heard from", a program that went quiet
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** Expected: 29 passed. Everything goes through the calls of 1a and 1b; no rule is written twice. **`take_mail` isn't one big change around them:** a `write` inside a `write` waits for itself for ever (`store.rs` says so). Instead `transact` in `store.rs` looks at `ctx.mail`: in the same transaction it notes the number and keeps the answer, also when a rule refuses the change, and when this request was answered before (`earlier_reply` leaves `transact` today before anything is saved, and the phone would send the same number for ever). An error of the disk or the database is no refusal. Below `Everything`, `Undo` takes back only a call whose changes are all on issues. `AGENTS.md` names the numbers and answers of mail among what is saved without an event. **Commit:** `git commit -m "core: make the phone's copy and take its changes"`

### Task 8: The Mac's post office, pairing and cancelling
**Files:** Create: `crates/server/src/phone/{post,pair,watch}.rs`. Modify: `crates/server/src/{lib,door,window}.rs`, `crates/wire/src/window.rs`, `web/src/store/calls.ts`, `crates/app/src/app.rs`. Test: `crates/server/tests/phone.rs` (a small stand-in for the online copy that can be told to lie). **Interfaces — Produces:** `post::pace(looking: bool, used: &Used, last: Ms, now: Ms) -> Pace`, pure; `WindowOp::{Phones, StartPairing, YesThatsMyPhone, CancelPhone, ForgetPhone, SetOnlineAddress, SwitchPhonesOff}`; `ForgetPhone` takes a line out of the list, and its box away: the keys go at once, the row only when the carrier has said yes. The level of a phone gives a right, so it isn't among them: it is chosen in the window that the app draws itself (`OnceKey` is typed there), and until that is there none above `DailyWork` can be chosen; `struct Picture { address, mailbox, door, mac_key, mac_sign_key, secret }` as `nl1.` + base64url.

- [ ] **Step 1: Write the failing tests:** pace over a simulated day gives the numbers in the table above, and slows at the share that was chosen (`step_every`); the first exchange comes at once after a sleep; a picture is dead after 5 minutes, after one use and after a new one; two hellos, in either order and also when one is made up, pair nobody and tell the owner (`a_second_hello_is_told`), but the same phone that says it again for a minute is one; no agent's key can pair, cancel or forget a phone; before the yes the phone gets no frame; "No" removes the box; cancelling works with the internet off, and the box is closed later, once; a carrier without room (507) gets the smaller door first, and the last message again; a phone that was forgotten without internet loses its box as soon as there is some, also after a restart; a cancelled phone's mail is refused and written down; each start begins a series that is higher, also with the clock set back and after a backup was put back; over 500 steps, or steps larger than the whole, make a new whole; a Cloudflare page instead of our answer (error 1027, or 429) means "used up until midnight UTC", then one try an hour; whatever end a carrier names, it is asked again after an hour at most; every end that is agreed with a carrier goes by the carrier's `now`, and pairing works with this Mac's clock an hour off, either way; over 1,000 refused strangers in a day tell the owner; served files that differ stop the sending and the taking and tell the owner, and what was done from phones since the last good look is listed, with Undo where there is one; the headers count as much as the files; after a sleep or a start the files are looked at before any mail is done; files that can't be fetched make mail wait until the next good look; no alarm after an update, put up by the walk, in Terminal or at a second place, nor after a backup was put back; an address (the carrier's, the app's) or a level that somebody wrote into the database is neither called nor given; after the yes a photo of the picture opens nothing, and pairing that is cut off at any step, on either side, goes on, also when the Mac stops right after the yes; the phone's mail number 1 comes through after a hello with a high number; mail that can't be opened is let go of by its one mark (`send_again`) and holds up nothing behind it; "cancelled" gets out after a restart, after a backup was put back, and after a Keychain that didn't answer for an hour; a box is opened only while pairing, also when keys came back with the whole Mac; on another computer none of the keys is used, the Mac's door key neither, and once it is set up there the old Mac gets no answer, stops and says so; mail is let go of only after database and Keychain have it, with a hard stop between any two of them; while a phone looks, a step comes at least every 5 minutes or as often as the allowance allows, says by when the next one comes, and an empty one doesn't count toward the 500; no key, address or box name in the log; a Keychain that says no, or doesn't answer, cancels nobody and is said in words; a test build refuses `https://`; the server doesn't wait for the post office when it stops; one phone's trouble doesn't hold up another's.
- [ ] **Step 2: Run, implement, run.** A task of its own beside `watch_files` in `serve_until` (`crates/server/src/lib.rs`), whose rounds run with `spawn_blocking`, with time limits of 10 seconds. It wakes for `when_changed` through `Live`, and ends with `live.over()`. The app hands it over in `Settings`, as it does the window; `nonlinear-server` has none unless a test gives it one. Nothing begins in a copy that is looked into (`CopyKind::Backup`) or in a practice copy. A test copy never gets at the everyday phones: the names in the Keychain hold a random word that the database keeps, so another folder finds nothing there. `non` and the window never wait for it. **Commit:** `git commit -m "server: exchange sealed bundles, pair and cancel phones"`

### Task 9: The phone's app: base, storage and working without internet
**Files:** Create: `web/phone.html`, `web/src/phone/{keys,copy,outbox,carrier,sw}.ts`. Modify: `web/vite.config.ts`. Test: `web/tests/phone/base.spec.ts`. **Interfaces — Produces:** a second `Carrier { call, changes, file }` (1b's Task 8) beside the window's, which answers from storage and writes into the outbox; IndexedDB stores `keys`, `copy`, `outbox`, `files`, `settings`. The store and its hooks are those of 1b (`new Store(carrier)`), unchanged. To them the phone's carrier is a server that always answers: a change counts as saved once it is safe in the outbox, and what is asked for afterwards has the outbox laid on top (`rowWith`, `viewWith` in `web/src/store/shown.ts`). So it is still there after a restart, and no button goes off because the Mac sleeps. What the Mac says comes through two hooks of the phone's own: `useWaitingForMac(about?)`, each change that the Mac hasn't done, with `takeBack`, a refusal or both values; and `useMac()`, `here`, `asleep`, `offline` or `used_up`, with the time.

- [ ] **Step 1: Write the failing tests** (Playwright's WebKit; phone, online copy and Mac together, all local): "in Safari it only explains how to add it, and never scans"; "no button goes off because the Mac sleeps"; "it opens without internet and shows the time of its copy"; "a change shows at once, waits for the Mac, and says when it is done"; "an answer waits five seconds, can be taken back, and is sent at once when the app is left"; "what no send was tried for can be taken back, and leaves no gap"; "closing the app in the middle of a send loses nothing and sends nothing twice"; "a gap in the steps asks for a whole and keeps the outbox"; "both values are shown when a field moved on, and either can be chosen"; "a new version of the app is taken at the next start, never in the middle of typing"; "a cancelled phone clears itself and shows no word any more"; "an empty, unknown or lying box never makes it clear anything"; "the Mac counts as here only by a sealed step, whatever the online copy says, also with the two clocks an hour apart"; "put back to an older state, it reads first, and goes on above the Mac's number with what never had one"; "what had a number at or below the Mac's, without an answer, waits with Do it again, and does nothing twice", the same for all that was kept after pairing anew, and with only the Mac's database put back; "a newest event that is older than before is said, and a Mac that is behind in its numbers makes it say Pair again"; "30 days after it last got a sealed step it clears its copy and keeps what waits", and never with "Never"; "only pictures open in the app, judged by their first bytes; a PDF goes to the iPhone, and nothing ever opens at the app's own address"; "full storage is said in words, and the outbox is saved before anything else"; "an issue with a script, a page or a strange link in it stays text"; "no text is in an address, in the console or in the service worker's cache".
- [ ] **Step 2: Run, implement, run.** Ask for `navigator.storage.persist()` after pairing. Send when the app opens, when it comes back to the front, when the internet returns, and right after each change. The service worker holds the app's files only. **Commit:** `git commit -m "web: add the phone's app and let it work without internet"`

### Task 10: The phone's screens
**Files:** Create: `web/src/phone/screens/{pair,waiting,inbox,issues,issue,new,search,between,crew,settings}/`; "While you were away" is `inbox/Away.tsx`. Test: one Playwright file for each

- [ ] **Step 1: Write the failing tests:** pairing by picture (a video file as camera), by photo and by pasting, with the digits; answer by choice, in own words, and "That's not what I said"; an accept that comes too late shows what was finished since; accept and send back with the proof in sight; "Go through all" goes from one to the next and ends in words; Issues in the drawing's groups; search in what the phone holds, which says what it doesn't hold; an issue's fields, talk and "Done means"; New issue with drafts that survive; Crew: who has what, and when last heard; "While you were away" at the top of the Inbox, in "may need a look" and "went well", after an hour away or what is set, only if there is something; tabs Waiting, Inbox, Issues, Crew with the same number as the icon; each screen at 390 × 844 and 320 × 568, light and dark, with the largest text size, by VoiceOver's tree, nothing to press smaller than 44 × 44, and nothing under the notch or the home bar.
- [ ] **Step 2: Run, implement as drawn, run.** Parts, icons and themes are those of 1b. The look chosen on the Mac comes along, until "Looks" in the phone's settings says otherwise.
- [ ] **Step 3: Use it in the Simulator,** each screen once, with a picture in the pull request. **Commit,** once for each screen: `git commit -m "web: add <the screen> on the phone"`

### Task 10b: One part for every guided way
**Waits for:** 1b's screens; Task 1 of stage 13, which has `Chapter`, `About` and the families of `NOT_SETTINGS`; a chat without tools (12a) for "Ask an agent". **Files:** Create: `crates/wire/src/walk.rs`, `crates/wire/walks/`, `crates/server/src/walks/mod.rs`, `web/src/walk/`, `scripts/walks.sh`. Modify: `crates/wire/src/{window,settings}.rs`, the command menu, `web/src/gallery/any-parts.tsx`, `AGENTS.md`. Test: `crates/wire/tests/walks.rs`, `crates/server/tests/walks.rs`, `web/tests/walk.spec.ts`. **Interfaces, produces:**
```rust
// A walk is data: one JSON file for each, built into the app. Putting a step right changes no code
pub struct Walk { pub id: String, pub title: String, pub chapter: Chapter,          // the chapter of the setup that it stands in. Without one the file isn't read
  pub company: Option<String>, pub gets: String, pub costs: String, pub have_ready: Vec<String>, pub minutes: Option<u32>,      // minutes: measured, else not there
  pub first: Vec<Vec<String>>,                                    // what has to work before, by walk: one out of each list. The phone: [["cloudflare", "cloudflare-terminal"]]. What counts is that the last look of one of them works, whichever way it was put up
  pub steps: Vec<Step>, pub beside: Vec<String>, pub away: Away, pub went_through: Option<Date> }       // beside: other walks to the same end, such as "cloudflare-terminal"
pub struct Step { pub id: String, pub does: String, pub see: String, pub go: Option<Go>, pub picture: Option<String>,
  pub asks: Vec<Ask>, pub check: StepCheck, pub can_do: Option<String>, pub fails: Vec<Fail> }
pub enum Go { Page(String), Mac(MacPane), Here(String) }         // https only; the Mac's own settings; a screen of ours
pub struct Ask { pub id: String, pub name: String, pub form: AskForm }     pub enum AskForm { Line, Choice(Vec<String>), Folder, Secret }     // Secret: the app draws the field, and the page never has what is typed
pub enum StepCheck { Looks(String), YouSay(String) }             // the name of a check in the code; or why nobody but the person can know
pub struct Fail { pub kind: String, pub words: String, pub probably: String, pub try_first: String }         // the last one of each step is "other"
pub struct Away { pub ends: String, pub stays: String, pub go: Option<Go>, pub does: String }

pub enum CheckSaid { Works { found: String }, NotYet, Failed { kind: String, theirs: Option<String> }, CantTell(String) }     // theirs: the company's words, whole. Outside text
pub trait WalkWork: Send + Sync {                                 // one for each walk, in crates/server/src/walks/
  fn check(&self, name: &str, with: &Asked) -> CheckSaid;         // changes nothing, uses no plan and costs nothing
  fn would(&self, name: &str) -> Vec<String>;                     // what "Do it for me" would do, one line each
  fn act(&self, name: &str, with: &mut Asked) -> CheckSaid;       // looks first at what is there already, so a second time does nothing twice
  fn take_away(&self, which: Option<i64>) -> CheckSaid; }
// `Connection` is made in stage 13's Task 1 and begins with four kinds. Which come later and with what stands there, and only there. Whoever makes a new kind changes the enum, `walk_of`, the tests of Step 1, and `LEAVES` and `how_set_up.rs` of stage 13, in one pull request
pub struct Connected { pub of: Connection, pub which: Option<i64> }               // one of them: the number of the account, the phone or the place. None where there can only be one
pub fn walk_of(c: &Connection) -> WalkOf;                         // a match without "else". enum WalkOf { Is(&'static str), Owed(&'static str) }
WindowOp::{Walks, WalkLook { walk, step }, WalkWould { walk, step }, WalkDo { walk, step }, WalkAskAgent { walk, step, to: ChatPlace }, WalkAway { walk, which: Option<i64> }}
```
```ts
<Walk id="phone" onDone={…} />       <ConnectHere id="phone" />        // the second: one line where something is missing. It opens the walk right there
```

**What is kept when somebody stops in the middle.** One entry in `prefs`, of the family `walk.`: which walk, the step, for each step done when it was seen to work, and whether it is on one page. Two that can be half done at once (two invitations) have a number behind the name. It is kept until it is done or taken away, however long that is. What was picked from a list, and a folder, are kept with it. Never kept: what was typed into a field, the company's words, and anything of a key. If a later step needs something that was typed, the walk begins again at the step that asks for it, and says why. When somebody comes back, every step that has a check is looked at again, because the world went on meanwhile. A key that was typed before is gone, and the step says so: "Paste a key again. Nonlinear didn't keep the last one."

**What the chat of "Ask an agent" gets,** as its first message, which the person sees in full before it goes: the walk and the step in our own words, "You should see this now", the name of the check, which kind of failure it was, what the company said (marked as outside text, and cleaned first, see below), and the versions of macOS and Nonlinear. **What it never gets:** a key or a piece of one, what was typed into any field, a name, a mail address, the number of an account, the address of an online copy. A company can send any of these back in its answer. So our code takes out of its words whatever was typed or pasted in this walk, whatever Nonlinear knows of the account, every mail address, and every long run of letters and digits that could be a key or a number, and writes "(taken out)" there. On the owner's own page the words stand whole, but for the key. It is a chat without tools, so it can explain and press nothing. The person picks which account or model answers, and one sentence says to which company the text goes. Without one the button says what is missing, and "Copy this for somebody" is beside it, with the same text.

- [ ] **Step 1: Write the failing tests for the data:**
```rust
every_walk_can_be_read_and_every_step_has_all_it_needs()      // a sentence, "You should see this now", a check, at least one Fail and "other" as the last
every_button_has_an_address_and_every_check_and_act_is_there()   // https only, and only to a host in the list of that company's own ones, which stands in the code and not in the file; each name is known to the WalkWork of that walk, and none there is without a step
every_connection_is_sorted()                                  // a match without "else" over every way in which something gets connected: SignInTo, the names in the Keychain, the devices, and from 9e on each kind of service in its table `connections`. A new one doesn't compile until it has its Connection
every_connection_has_a_walk_or_says_who_owes_it()             // and every walk is one of a connection, or says what else it is for
what_has_to_come_first_goes_in_no_circle()
a_secret_is_only_ever_asked_for_by_the_app()                  // no Ask of the form Secret reaches the page as a field
nothing_is_guessed()                                          // a walk nobody went through says "Not tried yet", and no minutes without a measure
no_word_that_talks_down()                                     // "simply", "just", "easy", "beginner", "don't worry"; and "Something went wrong" by itself
```
- [ ] **Step 2: Run them** (they don't compile), **implement, run again.** `cargo test -p nonlinear-wire --test walks`. Expected: 8 passed. An AI account and GitHub are `Owed("Task 10d")` until then.
- [ ] **Step 3: Write the failing tests for the server,** with a made-up walk whose work can be told to fail:
```rust
a_green_tick_only_after_a_look_that_worked()                  // YouSay is never green; CantTell says why
a_check_changes_nothing_and_asks_no_model()
do_it_for_me_does_what_it_said_and_nothing_before_the_press()
stopped_at_any_moment_it_goes_on_and_nothing_half_done_is_used()   // 100 hard stops; also with the app ended while a check waits
what_worked_before_is_looked_at_again()
a_marker_word_as_key_is_nowhere()                             // in prefs, history, log, error, answer, backup, what is copied, or the chat; also when the company sends it back in its answer
a_marker_word_of_the_person_is_not_in_the_chat()              // name, mail address, number of the account, address of the online copy, each field
done_there_and_the_answer_lost_it_isnt_done_twice()           // each act is cut off right after the company did it, then the step is gone through again
two_windows_never_take_a_step_back()                          // steps that are done are only ever added to what is kept, whichever window says so later
the_company_says_something_new()                              // an answer nobody planned for: "other", with their words whole
the_companys_words_give_no_orders()                           // they stay outside text, for the agent in the chat as well
what_a_company_sends_back_is_cleaned_first()                  // its answer with the key, half of it, the mail address and the number of an account in it: gone from the chat and from what is copied, and the owner sees the text before it goes
a_wait_has_no_end_of_ours()                                   // a check that isn't done yet goes on looking while the page is open, and "Look again" is there
```
- [ ] **Step 4: Run, implement, run.** Expected: 13 passed.
- [ ] **Step 5: Write the failing browser tests:** "one thing on each page, and it goes on by itself once it worked"; "before the first step it says what one needs, what it costs and what one gets"; "a failed step says what came back, what it probably is, what to try first, and the company's words to copy"; "It looks different here shows the words without the picture, and the day"; "I know how this works has every field on one page, looks at all of them at once, and names the one that didn't work"; "stopped and opened again, also in another window, it is at the same step"; "Later is on every page"; "⌘K finds every walk as Set up…"; "a page that misses something has one line that opens the walk right there, and it is gone once it works"; "Ask an agent shows its whole first message before it goes"; "Take this connection away says what ends and what stays, before the press"; "the whole way with the keyboard alone and by VoiceOver's tree, and a new step is read out". Words that somebody may want explained have the little "i" of stage 13, and nothing is explained unasked.
- [ ] **Step 6: Run, implement as drawn, run.** `scripts/walks.sh` opens each address once and lists the walks by the day on which somebody last went through them. It is run by hand, because GitHub's checks don't go to other companies' pages. `AGENTS.md`: how to write a walk. **Commit:** `git commit -m "wire, server, web: one guided way for whatever gets connected"`

### Task 10c: The first two walks: the phone, and Cloudflare
**Waits for:** 10b, 8, 10, 11, 12, and `crates/server/src/put_up.rs`, which is Task 4 of the plan "Where it runs". **That task comes before this one,** and this one builds nothing of it a second time: it puts the online copy up by Cloudflare's own calls, with `OnceKey`, a type that can't be printed or saved, typed in the pane that the app draws. **Files:** Create: `crates/wire/walks/{phone,cloudflare,cloudflare-terminal}.json`, `crates/server/src/walks/{phone,cloudflare}.rs`. Test: `crates/server/tests/first_walks.rs` (with the stand-ins of Task 8 and of `put_up.rs`), `web/tests/first-walks.spec.ts`

| Cloudflare: what one does | How it is looked at |
|---|---|
| 1. Sign in at Cloudflare, or make an account. "Best one with nothing else in it, and without a card. Turn on two-factor sign-in: whoever gets in there can put a false app on your phone. And don't stay signed in there on the phone" | You say so. A new account can't be told from an old one without a key |
| 2. "Make a key." The button opens Cloudflare's page with the form filled in: the name, and the one right it needs (`workers_scripts`, edit). There: the shortest end, "Create token", copy | You say so |
| 3. Paste it into the field | Cloudflare is asked whether the key works, and which accounts it opens. If there are several, one is picked. The page shows the one that is meant, by its name at Cloudflare, with the programs that are in it already, and asks "Is this the one?" when there are any. After the paste the clipboard is emptied, if nothing else was copied since (its counter says so; what is in it isn't read), and the page says that |
| 4. "Put it up": this Mac does it, after one press. Under it what it does, line by line, and that no other program is touched | The calls themselves. If an account has no address of its own there yet, one is made first, and it says so |
| 5. Nothing to do: Nonlinear looks from outside | What Task 15, Step 5 lists, by a program: no answer without a key, the headers, the files byte for byte, a piece there and back |
| 6. "Delete the key now", with the button to the page | You say so, because Nonlinear has forgotten it by then. If somebody doesn't, it ends by the day that was chosen in step 2. **Whoever stops after step 2** is told that the key still works at Cloudflare, with the same button, and the walk stays "half done" with that sentence until one says "It's deleted" or "It has ended" |

| The phone: what one does | How it is looked at |
|---|---|
| First: the online copy has to work. If it doesn't yet, its walk opens here, and this one goes on after it | Its last step, again |
| 1. Point the iPhone's camera at the first picture, and add the page to the Home Screen | You say so. The Mac hears nothing of a phone before step 2 |
| 2. Open it from the Home Screen, and scan the second picture. "The camera doesn't start": take a photo, or paste the code | The phone's first message has come |
| 3. The same six digits on both? "Yes, that's my phone" | The press, and then the phone says that it has everything |
| 4. Allow notices on the phone, and get the first one | Apple has taken it. Whether it was seen, you say |

- [ ] **Step 1: Write the failing tests:** `the_form_at_cloudflare_asks_for_one_right_only` (Cloudflare drops a word it doesn't know without a notice, so the test holds the whole address against the list of its page); `the_key_is_gone_after_the_last_call` (after step 5, also when step 4 fails twice, and when the walk is left; and from the clipboard, but never something that was copied after it); `whoever_stops_with_a_key_there_is_told`; `each_answer_of_cloudflare_has_its_words` (a wrong key, one that has ended, one without the right, several accounts, no address yet, the limit for calls, no internet, a page in place of an answer); `a_half_put_up_copy_is_used_by_nothing`; `another_program_there_is_named_and_left_alone`; `what_the_owners_yes_is_missing_for_says_so` (before Task 15 both walks show everything and connect nothing); `the_phones_walk_begins_with_what_is_missing`; `a_picture_that_ended_is_made_anew_and_the_step_stays`; `each_answer_of_a_phone_has_its_words` (too old, a camera that was refused, opened in Safari, other digits, scanned by a second phone); `taking_it_away_says_what_stays` (the online copy: the account and its programs stay at Cloudflare; taking down needs a new key, or one does it on Cloudflare's page, from any computer, also when a phone is lost and the Mac is far away; first it names each phone that hasn't cleared itself, canceled ones too, because whoever gets that address next could read them; the phone: "Cancel this phone…" of Task 11, and no second one). Expected: 11 passed.
- [ ] **Step 2: Run, implement, run.** The page Phones of Task 11 opens the phone's walk, and one test goes through all of it from there. The page has no steps of its own. "Do it in Terminal instead" is the third file, with the commands of Task 15, Step 4, to copy one by one.
- [ ] **Step 3: Somebody who has never done it goes through both,** against the stand-ins: an agent that sees the pages only. Each stop is mended. The first time for real is Task 15. Then the day and the minutes come into the files. **Commit:** `git commit -m "server, web: guide the way to a phone and to Cloudflare"`

### Task 10d: The walks for what 1b connects: AI accounts, and GitHub

**Waits for:** 10b, and 1b's Tasks 16 and 18, whose pages open them. It hangs on nothing of the phone. **Files:** Create: `crates/wire/walks/{claude,codex,gemini,github}.json`, `crates/server/src/walks/{ai_account,github}.rs`. Modify: the pages AI accounts and GitHub, `walk_of`. Test: `crates/server/tests/first_walks.rs`, `web/tests/first-walks.spec.ts`

- [ ] **Step 1: Write the failing tests:** each of the four goes from "not on this Mac yet" to "Works": install the program by its company's own way, "Sign in…" as 1b has it, in Terminal and by the company itself, then the same look as on the page AI accounts, or for GitHub one small question; stopped and gone on with at each step; a second account of the same company, with its own name; each answer that 1b knows ("a paid key", "can't tell", signed out, too old a version) has its words, and nothing else counts as a tick; `nothing_of_stage_2_is_owed_any_more`. With made-up programs, as in 1b: no test starts a real one or signs in.
- [ ] **Step 2: Run, implement, run.** The two pages keep their lists and lose their own steps. **Commit:** `git commit -m "server, web: guide the way to an AI account and to GitHub"`

### Task 11: On the Mac: phones, the inbox in two parts with its summary, following, quiet hours
**Files:** Create: `web/src/screens/preferences/phones/`, `web/src/screens/inbox/away.tsx`, `web/src/screens/inbox/group-away.ts`. Modify: `web/src/screens/{inbox,issue,project,preferences,mine}/`. Test: `web/tests/{phones,inbox,follow}.spec.ts`

- [ ] **Step 1: Write the failing tests:** Phones, the fourth page of Preferences, shows each phone, when it was last here, what it may do, how much of the day's allowance is used, how much text goes along, "Cancel this phone…", and "Switch it all off…"; canceling lists what came from that phone: first what went to agents, then the rest, with Undo where there is one; what to do away from this Mac stands there before it is needed; a phone that pairs again can take the place of its old line, whose keys and box go then; "Add a phone…" opens the part of Task 10b right there with the walk that is called `phone`, and the page has no steps of its own (a made-up walk stands in for it here; the real one comes with Task 10c, which tries it from this page); the second picture hides itself after 5 minutes or when the window loses the front; the inbox has "What matters" and "The rest", and each kind can be moved; the bell on an issue and a project has three levels, and says what each one does; `Shift` `S` follows and unfollows; My issues shows what is followed; quiet hours with their zone; "While you were away", at the top of the Inbox, groups the same lines the same way as the phone (`groupAway`, one pure function for both).
- [ ] **Step 2: Run, implement as drawn, run.** The rows marked 2 in `docs/linear-parity.md` are set to done with their pull request: inbox, priority inbox, notification settings and subscriptions; Pulse; project notifications; and with Tasks 9 and 10 the mobile app and working without internet. Daily check-ins: "While you were away" here, the daily report in 9b. **Commit:** `git commit -m "web: add phones, following and while you were away"`

### Task 12: Notices on the phone
**Files:** Create: `crates/server/src/phone/push.rs`. Modify: `inbox.rs`, `web/src/phone/screens/settings/`. Test: `crates/server/tests/push.rs` (with a stand-in for Apple). **Interfaces — Produces:** `push::notice(line: &InboxLine, waiting: u32) -> Declarative`; `Declarative { web_push: 8030, notification: { title, body, navigate, app_badge, tag } }`, with the words of the drawing `PhoneLock`.

- [ ] **Step 1: Write the failing tests:** each kind has its sentence with a name, and as it is at first a marker word in title, question and comment is never in it; with "Also the title" only the title is, and with "Only that something waits" no name either; on by default for a question, stuck, needs your check, and a failed backup; quiet hours hold all of them, and at the end one says how many are still open; five within a minute are one; nothing goes to the phone while the owner is using the window, unless it is still unread after 2 minutes; something answered meanwhile isn't sent; 410 from Apple forgets the address and says so on the Mac; so does canceling a phone, in the same step; a new address for a phone's notices is said in the inbox, because it would go on after somebody gave the phone back; Apple is told how long to keep a notice (`TTL`: what is set, a day at first), and no open label goes along (`Topic`); 429 and 5xx wait and try again, until the notice is as old as is set; the signature is renewed at most once an hour; the sender's contact in it is the public repository's address, never a person's; the phone's notice address is in the Keychain and in no log; only `https://*.push.apple.com` is ever called.
- [ ] **Step 2: Run, implement, run.** `with_vapid` signs anew for each notice (read in the source of 0.6.0). So sign with `VapidSignature::sign`, which its page has for this, and keep the header for an hour. Asking for permission happens on a press in the phone's settings, as WebKit requires. **Commit:** `git commit -m "server: tell the phone when something needs the owner"`

### Task 13: Prove it with stand-ins
**Files:** Create: `web/tests/phone/proof.spec.ts`, `docs/notes/stage-2-results.md`

- [ ] **Step 1:** Points 1 to 5 of "It works when", 20 times each, with the online copy, the Mac's program and the phone's app each killed and started at random moments. Print the slowest.
- [ ] **Step 2: The lying copy:** a stand-in that repeats, drops, swaps, delays, mixes boxes, gives back yesterday's state, and holds back only the newest while it says that the Mac is there. After 2,000 random lies the phone and the Mac have the same content or say plainly that they don't. No change is done twice.
- [ ] **Step 3: A long day:** 24 hours of a busy fleet in simulated time, with two sleeps and two phones. The rows and requests that the stand-in counted stand beside the table above.
- [ ] **Step 4: A marker word** is searched for in the online copy's files, its traffic, all logs and the notices.
- [ ] **Step 5: Write the results,** also what stand-ins can't show: Cloudflare's 10 ms, Apple's delivery, weeks of storage. `git commit -m "docs: record what stage 2 proved without the internet"`

### Task 14: The attack
**Files:** Modify: `docs/security/phone.md`. Create: a failing test for each finding

- [ ] **Step 1: A fresh agent,** who has built nothing here, gets the program's text, a running local set with made-up data, and Task 2's file. The job: read a word without a key; act as the owner; do more than this phone's level allows; bring back a cancelled phone; have something done twice or lost; get in while pairing, or later with a photo of the picture; turn a text or a file into a program; put a false app there without the Mac saying so; have an answer land at another question after a backup was put back; learn more from the online copy than the short design admits; get the key out of the walk for Cloudflare, by a failed step, a crash, the chat of "Ask an agent" or an answer that Cloudflare never gave; make the Mac slow or stop it. It writes attacks that run, not opinions. **Only against the copies on this Mac, never against Cloudflare or Apple.**
- [ ] **Step 2: The same from an agent of another model family,** without the first one's findings.
- [ ] **Step 3: Each finding** gets a failing test, then its repair, then the same attack again. What isn't repaired goes into "what is left over", with the reason.
- [ ] **Step 4: The packages:** `cargo deny`, `npm audit`, the lock files of `web/` and `online/`, and what is really in the built files. **Commit:** `git commit -m "docs, server, web, online: repair what the attack found"`

### Task 15: The owner's yes, and going live
- [ ] **Step 1: One page for the owner:** what opens, what the attack found and what was done, what is left over, how to switch it off. No sentence that needs technical knowledge.
- [ ] **Step 2 (owner): Say yes, in your own words, to this page.** An agent's word, an older yes and silence don't count. Without it the stage ends here.
- [ ] **Step 3 (owner): The account.** In Cloudflare's own pages: the Workers plan says Free; there is no card on file; nothing else runs there; two-factor sign-in is on.
- [ ] **Step 4 (owner): Go through the walk for Cloudflare** (Task 10c), the first time for real. It does everything that is needed, and closes with "Delete the key now". Write down each stop, the day and the minutes. *In Terminal instead,* an agent reads along: first `unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL`, because those go before every sign-in and may belong to another account. Then `export CLOUDFLARE_AUTH_USE_KEYRING=true` and `npx wrangler login --use-keyring`. Without them the tool keeps its sign-in in an open file that every agent on this Mac can read; with the option alone it falls back to that file with only a warning when the Keychain doesn't answer, and with the variable it stops instead (its page "General commands"). Then `npx wrangler whoami` has to say "Encrypted file … with key in macOS Keychain", and `default.toml` in its settings folder must not be there. If either is otherwise: `npx wrangler logout`, and stop here. It also names the account: is it the right one? Then `npm run deploy` with the two values that Nonlinear shows (the fingerprint of its door key, and a random name; the script hands the first one over with `--secrets-file`, as JSON, from a folder that it clears), then `npx wrangler logout`. Paste the address into Nonlinear.
- [ ] **Step 5: Look from outside,** by hand and once by another way than the walk's own check: no answer without a key, the headers, no logs, no preview addresses, files byte for byte. A whole of 6 MB goes up and down without error 1102 (too much computing); if not, smaller pieces. A request from the Mac isn't stopped by Cloudflare's browser check.
- [ ] **Step 6 (owner): First with a test copy** (the release app on a test folder) and made-up work: pair by the walk, answer, flight mode, a notice, cancel, pair again. Then with the real one.
- [ ] **Step 7: One full working day.** Compare Cloudflare's numbers with the Mac's own count and the table. Over 30% of the requests or rows: slow the pace, and measure again. **(owner)** Then practise switching off: "Switch phones off" on the Mac, `npx wrangler delete` or Cloudflare's own page, and put it back.
- [ ] **Step 8: Write the results,** and after 7, 14 and 30 days whether the phone still had its key and data. `README.md` and `AGENTS.md`: a later change to `online/`, to sealing or to pairing needs Tasks 2 and 14 again for that change; putting up a new version of the screens doesn't. `git commit -m "docs: record the first weeks with the phone"`

## What this plan leaves for later
A part of the phone's bundle for what comes from another home (9f, Task 10f). The walks for everything else: each comes with what it connects. Rooms and their tab (5). The orchestrator's chat on the phone, and an open line in place of asking (6). Snooze, and fonts of your own on the phone (4). "Also allow and start agents" (12b, its Task 15, with an attack of its own). Reading changes and answering notes on lines (11a, its Task 8). Merging from the phone (9c). A daily report (9b). Photos and files from the phone (with the capture button, 9d). Cloud agents through the same door (10, with its own review and yes). Android: the same app should work there, but nobody has tried it.

## Read for this plan, on 2026-12-26
- **Read again in the evening of 2026-12-26.** In brackets the day on which Cloudflare last changed the page.
- Cloudflare: Workers limits (2026-12-22: 100,000 requests a day, reset at midnight UTC, error 1027; 10 ms) `developers.cloudflare.com/workers/platform/limits/`; static files free and not counted, and 429 for the rest past the limit `…/workers/static-assets/billing-and-limitations/` (2026-11-12); D1 `…/d1/platform/limits/`, `…/d1/platform/pricing/`, `…/d1/worker-api/`; KV `…/kv/platform/limits/`; Durable Objects `…/durable-objects/platform/limits/` (2026-12-22), `…/platform/pricing/` (2026-12-23: past the rows of a day an object "cannot start until the limits reset"), `…/api/sqlite-storage-api/` (30 days of recovery); logs on by default `…/workers/observability/logs/workers-logs/`; sign-in file and `--use-keyring` `…/workers/wrangler/commands/general/`; browser check, and "personal or hobby projects" `…/workers/configuration/routing/workers-dev/` (2026-11-06). "No credit card required" stands on `www.cloudflare.com/developer-platform/products/workers/`; `workers.cloudflare.com/plans`, which said it too, leads to another page now. Payment details for Access even on its free plan `…/cloudflare-one/setup/` (2026-10-12). Paid plans from the command line, with a card on file `…/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/`. Required secrets `…/workers/wrangler/configuration/` (2026-12-22).
- Apple and WebKit: web push `developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers` (no Apple developer account needed); `webkit.org/blog/13878`, `/16535` (declarative), `/14112` (badge), `/14403` (storage, `persist()`); no seven-day limit for Home Screen apps, storage apart from Safari `webkit.org/tracking-prevention`; WebKit bugs 328001 with 312279 (X25519, repaired 2026-11-09), 282327, 327237 and 332895 (camera, all open); the release notes of Safari 18.4, 26, 27 and 27.1 to 27.3: nothing in them changes notices, storage or the camera for Home Screen apps, and from iOS 26 on every page that is put there opens as an app unless the owner switches that off while adding it; passkeys go to all devices of an Apple Account `support.apple.com/102195`; `support.apple.com` on locking an app, Universal Clipboard and erasing a lost iPhone.
- RFC 9180, sections 5, 9.1, 9.5 and 9.7, and its full test vectors (`test-vectors/origrfc-5f503c5.json` in the `hpke` repository); the readmes of `hpke`, `@hpke/core`, `qr`, `ureq` and `web-push-native`; Linear's help pages on inbox, notifications, Pulse and project notifications.
- **For the walks, on 2026-12-27, through a summary of each page:** `developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/` (an address that fills in the form for a key; `workers_scripts`; words it doesn't know "are dropped silently and no notice is shown"), `…/fundamentals/api/get-started/create-token/` (shown once; an end of 7 days or one of your own; `GET /user/tokens/verify`), `…/api/resources/workers/subresources/subdomains/methods/update/` (an account's address is made with the same right), `…/workers/static-assets/direct-upload/`. **Not said there:** which right the list of accounts needs, and whether a key can delete itself. Task 4 of "Where it runs" tries the first. The second isn't needed.
- **Not found in any documentation, so in a trial or in Task 15:** the object's computing time on the free plan, background sending on iOS, Face ID for web apps, notices in the Simulator, how the browser check treats a Rust program.
