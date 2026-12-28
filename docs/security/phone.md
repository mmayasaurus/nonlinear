# Who could attack the phone, and how

Written on 2026-12-28, before any code of Tasks 5 to 12 of the [phone's plan](../superpowers/plans/2026-12-26-stage-2-the-phone.md). A name such as `nothing_before_the_yes` (8) is a test and the task that writes it. Only those of the kit (`crates/carry-kit`) exist by now. What an attack finds is added later (Task 14).

## What lies where

The Mac and the phone never speak to each other directly. Between them is a **carrier**: a small program at an address on the internet, at first in the owner's own Cloudflare account. It has a **box** for each phone. Both sides put **frames** there: sealed (locked) pieces with a small open label.

| | Keys it has | What lies there |
|---|---|---|
| **The Mac** | Two **key pairs**, one to open and one to sign. (What is locked with the public half opens only with the private half.) For each phone a **secret** and a **door key**, two long random numbers. All in the Keychain, the Mac's safe for passwords | Everything, readable, in the database |
| **The phone** | Two key pairs of its own, its secret, its door key. A program in the page can use the private halves, but can't copy them out | A copy of open work, at most 6 MB, and what waits to be sent. Readable, in the browser's storage, behind the phone's own lock |
| **The carrier** | None that opens a text. Of each door key it keeps only a **fingerprint**, a number that can't be turned back into the key. (It sees the key itself with each call, and could do nothing with it that it can't do anyway) | The frames |
| **The app's address.** At Cloudflare the same place | None | The app's files. **Whoever can change them decides what runs on the phone** |
| **Apple** | The public half of the key that signs notices | Notices, sealed for the phone, until they are delivered |

All lines use `https`, the web's usual lock. Nobody can call the Mac: it asks the carrier, and it sends notices to Apple.

**The seal** is [HPKE](https://www.rfc-editor.org/rfc/rfc9180.html), a published standard. A frame to the phone opens only with that phone's private key and its secret, and only if the Mac's private key locked it. The other way it is the same. Everybody can read the label (box, direction, series, number, piece, `fresh`), and nobody can change it.

**What the carrier sees all the same:** how many phones there are, their internet addresses, and when, which way and how much passes. Sizes come in steps of 4 KB. So it can guess what is a whole copy and what an answer, and know a file again by its size. `series` is the moment at which Nonlinear was started. The number of a piece of **mail** (what the phone sends) counts all that this phone ever sent. So it learns when the owner is awake, and roughly where. No word, name or issue number.

## Who, and what stops them

| Who, and what they want | What stops them | What stays possible | Test (task) |
|---|---|---|---|
| **A stranger with the address:** read, get in | Without the right door key every call gets the same empty 404. A door key opens no text | They can load the app's files. Nothing of the owner's is in them | `a_stranger_learns_nothing` (6), the kit |
| **A stranger who uses up the day** | Nothing. Their calls write nothing down, but each one [starts the program](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), and [100,000 a day](https://developers.cloudflare.com/workers/platform/limits/) are free | No news until midnight UTC. It costs nothing, and nothing is lost | `a_stranger_costs_no_row` (6), `used_up_is_said_and_nothing_is_lost` (8) |
| **Somebody who gets the pairing code,** by a photo, over the shoulder or from the clipboard: be the phone | It works once, for 5 minutes. A second phone is refused, and the Mac says so. Both screens show six digits made from the phone's first message, and nothing is sent before the yes | The owner says yes without comparing. And point 5 below | `a_picture_works_once`, `nothing_before_the_yes`, `a_second_hello_is_told` (8) |
| **Somebody with the locked phone** | Its lock. A notice says who and what kind of thing, never a word of an issue | Names of agents, and how many things wait. The iPhone can [hide that too](https://support.apple.com/108781) | `no_word_of_an_issue_in_a_notice` (12) |
| **Somebody with the unlocked phone** | They are the owner, up to that phone's level. `PhoneOp` lists all that can be asked for, and the Mac looks at the level each time | All of that level. **And at every level they can tell the owner's agents what to do,** by an answer or a comment. Agents work with the owner's rights | `the_phone_can_do_what_is_on_its_list_and_nothing_else`, `each_phone_has_its_own_level` (7) |
| **A lost phone, canceled while it is offline** | From the moment of the press the Mac takes nothing from it. The sealed "canceled" clears it | It keeps its copy until it hears that, and a thief can keep it offline | `cancelling_works_without_internet` (8), "a cancelled phone clears itself" (9) |
| **Two phones, one stolen** | Each has a box and keys of its own. Neither opens the other's frames. Canceling one leaves the other alone | What it did before counts as the owner's | `a_frame_for_another_phone_or_the_other_way_is_refused` (5) |
| **An old backup put back:** old mail is done again, a canceled phone returns | The last mail number is in the Keychain too, and the higher one counts. A canceled phone's keys are gone from there. Each frame has a new key, so nothing is locked twice with the same one | Points 8 to 11. After the *whole* Mac was put back, a carrier that kept old mail can have it done once more | `old_mail_does_nothing_after_a_backup_is_put_back`, `a_cancelled_phone_stays_cancelled_after_a_backup_is_put_back` (7) |
| **Cloudflare, or whoever reads what it stores** | The seal. Whoever may change the program can [open its tables](https://developers.cloudflare.com/durable-objects/observability/data-studio/) and finds sealed bytes | What stands above. What was deleted can be [brought back for 30 days](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). If a private key ever gets out, all that was recorded for it [can be opened](https://www.rfc-editor.org/rfc/rfc9180.html#section-9.7.4) | `the_open_head_says_only_what_it_must` (5), a marker word (13) |
| **A carrier that lies:** repeats, swaps, mixes boxes, shows yesterday, or each phone something else | Series and number are sealed in. The phone takes only the next one, or a newer whole from its beginning. The Mac takes only the next piece of mail | Holding back. Two phones can then show different times | `every_order_case_has_its_verdict` (5), the lying copy (13) |
| **Whoever controls the app's address,** by the Cloudflare account, a key for it, or a domain: put up a false app. It could use the phone's keys, read its copy, and write mail as the owner | **Nothing prevents it.** Two-factor sign-in makes it hard. Each hour the Mac compares the files | What keeps the app on the phone (its *service worker*) looks for a newer version [by itself](https://w3c.github.io/ServiceWorker/#update-algorithm), and the old app can't refuse it. And the Mac says its name when it looks, so it can be shown the right files and the phone false ones | `files_that_differ_stop_the_sending` (8) |
| **Whoever controls the phone's network** | `https`, and the seal below it. All of `.dev` stands on [the list](https://hstspreload.org/?domain=dev) of what browsers open only with the lock | They see the address, times and amounts. A phone that trusts a certificate of a company or school can be shown a false app | `one_changed_bit_anywhere_is_refused` (5) |
| **Apple** | Notices are [locked for the phone](https://www.rfc-editor.org/rfc/rfc8291.html) | It sees when and how many. It makes the phone's system, so whoever has an iPhone trusts it | a marker word (13) |
| **A program or agent on this Mac** | For the board nothing: it runs as the owner. For the phone's keys the Keychain, which asks the owner. Pairing needs the window's key | "Always Allow" by mistake. A program that may see the screen or press keys can read the code and press the yes | `no_agent_can_pair_or_cancel` (8), the Keychain trial (3) |
| **Text in an issue that wants to be a program** | It is drawn as text. The page's policy runs only our own scripts and loads nothing from elsewhere. A link opens outside, after a press | A mistake in our own page: then it could do what a false app can. Words that talk the owner into something | "an issue with a script, a page or a strange link in it stays text" (9) |
| **A broken or hostile package** | Few of them, exact versions, none runs anything while it is installed. What is in the finished files is looked at | One that is bad in the very version that we picked | Task 14, Step 4 |
| **Nobody: the browser's storage is cleared** | A Home Screen app is [left out of the seven-day clearing](https://webkit.org/tracking-prevention/), and asks [to keep its data](https://webkit.org/blog/14403/updates-to-storage-policy/) | The owner clears it or deletes the app. Then the keys and what waits are gone. The app always shows how much waits | "full storage is said in words" (9), the trial (3) |
| **Whoever gets the key for Cloudflare** out of the guided way | It is only in memory, never saved, never in a message | If it gets out, it can put up a false app until it ends. So: the shortest end, and "Delete the key now" | `the_key_is_gone_after_the_last_call` (10c) |

**The other ways** ([Where it runs](../superpowers/plans/2026-12-27-where-it-runs.md)) change who sits in the middle, not the seal. *Supabase* can't hand out the app, so that lies at a second address: Supabase can only hold back, and whoever has the second place can put up a false app. *A server of one's own:* whoever runs it is in Cloudflare's place, and has to keep it mended. *Straight to this Mac:* nobody is in the middle, but now there is a door to the Mac. It has to be the carrier's and never the server's.

**When other people share over the same line** (stages 9f and 9g), a frame is for many. Then a shared key doesn't say who wrote something, so each frame is signed too. That is a wider door, and this file and the attack are done again for it.

## What is missing in the plans

The first five weigh most. Each has the smallest thing that closes it, and the task that has to do it, of the phone's plan if no other is named. The plans say it now, too.

| | What is missing | What closes it | Task |
|---|---|---|---|
| 1 | When the app's files were changed, the Mac stops *sending*. Nothing says that it stops *taking*. So a false app could go on giving orders | It takes nothing either. What came since the last good look waits with "Do it" and "Leave it". After a sleep or a start it looks at the files first. It compares with what was *put up*, or each update of Nonlinear would look like an attack | 8 |
| 2 | Nobody on the phone notices a false app | The Mac says, sealed, when new files were put up. A browser [tells the running app](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/updatefound_event) of another version. If the Mac announced none, the app says so, sends nothing more, and tells the Mac. A chance, not a wall | 9, 3 |
| 3 | What an unlocked phone can do is said only at the two highest levels | One true sentence at each level: whoever has the unlocked phone, or the account behind the app, speaks to your agents as you. What agents read says "from the iPhone" | 7, 11 |
| 4 | Rights are given in a window that the app draws itself, says the plan. But "Yes, that's my phone" is a call of the page, and for the level there is none | Both go into that window, the one in which the key for Cloudflare is typed. Until it exists, no level above "The daily work" can be chosen | 8, 11 |
| 5 | The door key and the secret in the code stay the phone's for good. Whoever has a photo can fill the box with rubbish, or put a frame where the next real one belongs | The code opens only a *meeting box*. After the yes the Mac sends, sealed, another box, door key and secret, and closes the first | 5, 8, 9 |
| 6 | Mail that can't be opened keeps its number, and the carrier drops the real one with the same number | The Mac lets go of that one (`send_again`), counts it and tells the owner. The phone sends its own again | 8 |
| 7 | Mail is sealed but not signed. Whoever once got the Mac's keys, say from an old disk, could write mail as the phone. [The standard warns of it](https://www.rfc-editor.org/rfc/rfc9180.html#section-9.1.1) and names the remedy | The phone signs each piece of mail with its second key pair, which it has anyway | 5 |
| 8 | A phone that was put back to an older state uses numbers again. The Mac takes the new mail for old, and the phone believes that it arrived | The Mac's answer names the mail's own random name too. Only that counts as done. Otherwise the phone asks, and sends it under a new number | 7, 9 |
| 9 | The whole Mac put back, Keychain too: it waits for a number that never comes again, and a canceled phone has its keys again | Mail says the lowest number that the phone still has, and the Mac goes on from there, only upward. It never opens a missing or closed box by itself: "Is this phone still yours?" | 7, 8 |
| 10 | After a backup is put back, question 57 can be another question. A waiting "yes" would answer that one | Mail names the last bundle that the phone had, and in words what it is about. If this database never made that bundle, the mail waits with "Do it" and "Leave it" | 7 |
| 11 | The series is only in the database. After a backup, with a clock that is behind, the phone would refuse everything new | It stands in the Keychain too, and the higher one counts | 8 |
| 12 | "Accept" doesn't say *which* finished work the owner saw. Hours later it may be another | `Check` names when that work was finished. If there is a newer one, both are shown and nothing is accepted | 7 |
| 13 | "Canceled" is sealed, then the keys are gone. Nothing says where it waits for the internet. And a closed box ends after 30 days: a phone that comes later never hears it | It takes the place of the phone's keys in the Keychain. The Mac puts it up again every 30 days until the owner says "Enough". The phone's address for notices is forgotten in the same step | 7, 8, 12 |
| 14 | "Nothing new" and "held back" look the same. That the Mac is there is said by the carrier (`home_at`), unsealed | While a phone looks, the Mac seals a step every 5 minutes, even an empty one, with its time. The phone goes only by that. About 200 of 100,000 rows a day | 8, 9 |
| 15 | With "Questions and titles only", `Want` still gets any cut text or file. And no level is named for quiet hours, read marks and following, which count for all devices | `Want` keeps to that choice. At "Answer and comment" none of the others can be asked for, so a stolen phone can't silence another one | 7 |
| 16 | How a file is opened. A web page or an SVG picture opened at the app's own address could run as the app. WebKit [had mistakes there](https://bugs.webkit.org/show_bug.cgi?id=245682) | Only PNG, JPEG, GIF, WebP and PDF open, judged by their first bytes. Anything else is shown as text or stays on the Mac | 9, 10 |
| 17 | What a lost phone did, and what to do away from the Mac | "Cancel this phone" lists what came from it, with Undo. The page says beforehand: from any computer, delete the program at Cloudflare. Then nothing reaches the Mac | 10c, 11 |
| 18 | The guide for Cloudflare doesn't name two-factor sign-in, the one thing that makes a false app hard | A line in its first step. And: don't stay signed in there on the phone | 10c |
| 19 | An address that is given up while a phone has the app from it. Whoever gets it next can read that phone's copy. So it is with a domain that runs out. For names under `workers.dev` it is undocumented | Before an address ends, the page names each phone that hasn't moved or cleared itself, canceled ones too | 10c, "Where it runs" 7 |
| 20 | Two Macs with the same keys, after all was copied to a new one. Each gets a part of the mail | The Mac notes beside the keys which computer it is. On another one the phones wait: "Should this Mac speak to your phones from now on?" | 8 |
| 21 | A phone that pairs again leaves its old line in the list, still valid | "Is it in the place of this one?" cancels the old one | 8, 11 |
| 22 | A new key for each frame is what makes a backup harmless for the seal. No test holds it, and 9g may use one key for a minute | A test. In 9g that key is never written down, and each start makes a new one | 5, 9g's 1 |
| 23 | How long Apple keeps a notice, and its open label `Topic` | A day at most ([Apple allows 30](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)), and no label | 12 |

**A choice that costs comfort** (Task 9). A lost phone that is never online again keeps its copy for ever. So, when it is opened and has heard nothing from the Mac: **after 30 days it clears its copy, and keeps what waits to be sent** / another number / Never. The Mac sends all of it again once they meet. With it, a long trip with the Mac switched off ends without a copy. Without it, whoever opens the phone after a year still reads what stood there.

## What nobody documents

Each is a line in the trials (Task 3). Until then nothing may count on it.

- **Whether an iPhone's backup holds a Home Screen app's data and keys,** and takes them to another iPhone. [WebKit's source](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/crypto/cocoa/SerializedCryptoKeyWrapCocoa.mm) locks such keys with one in the Keychain and says nothing there of backups. By default, says [Apple](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlocked), such items "migrate to a new device when using encrypted backups". So they may well travel. The web's standard promises only that no script can read a key, [not how it lies on the disk](https://w3c.github.io/webcrypto/#security-developers).
- Whether "Clear History and Website Data" also clears Home Screen apps.
- Whether a running app hears of a false version before that one takes over.

## What is left over

For the owner, word for word on the page of Task 15.

1. The app on your phone comes from an address on the internet. Whoever gets into the account behind it can put a false app there. That one could read what is on your phone and speak to your agents as you. We make this hard, and look for it every hour. But we can't rule it out, and a careful attacker wouldn't be noticed. So use two-factor sign-in there.
2. Whoever has your unlocked phone is you, until you cancel it. They can also tell your agents what to do.
3. A lost phone keeps what it had. After you canceled it, it clears itself when Nonlinear is next opened on it with internet. Without internet it does so after 30 days, if you left that as it was. So also erase it with Apple's Find My.
4. Away from your Mac you can't cancel a phone. But you can sign in to the account behind the address from any computer and delete the program there. Then no phone reaches your Mac.
5. The company in the middle can't read a word. It can see when you use your phone, from where, and how much passes.
6. It can hold messages back. Your phone then shows since when it has heard nothing.
7. A stranger who knows the address can use up the free day. Then your phone gets nothing new until midnight UTC. It costs nothing, and nothing is lost.
8. When you pair a phone, compare the six digits. If you say yes to other digits, somebody else's phone is in.
9. Programs and agents on your Mac work as you. If one asks for Nonlinear's keys, the Mac asks you. Say no if you don't know why.
10. If the app's data on the phone is cleared, what wasn't sent yet is gone. The phone always shows how much that is.
11. The two libraries that lock and unlock say themselves that no outside expert has formally checked them. Both are tested against the standard's own examples, and so is Nonlinear.
12. Somebody who records the locked pieces today, and gets hold of a key one day, can open them then.
