# Who could attack the phone, and how

Written on 2026-12-28, before any code of Tasks 5 to 12 of the [phone's plan](../superpowers/plans/2026-12-26-stage-2-the-phone.md). A name such as `nothing_before_the_yes` (8) is a test and the task that writes it. The tests of the kit (`crates/carry-kit`) and Task 5 now exist.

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

**The seal** is [HPKE](https://www.rfc-editor.org/rfc/rfc9180.html), a published standard. A frame to the phone opens only with that phone's private key and its secret, and nobody can make one without the keys of the Mac or of that phone. The other way it is the same, and there the phone signs its mail as well, so the Mac's keys alone can't make any. Everybody can read the label (box, direction, series, number, piece, `fresh`), and nobody can change it.

**What the carrier sees all the same:** how many phones there are, their internet addresses, and when, which way and how much passes. Sizes come in steps of 4 KB. So it can guess what is a whole copy and what an answer, and know a file again by its size. `series` is the moment at which Nonlinear was started. The number of a piece of **mail** (what the phone sends) counts all that this phone ever sent. So it learns when the owner is awake, and roughly where. No word, name or issue number.

## Who, and what stops them

| Who, and what they want | What stops them | What stays possible | Test (task) |
|---|---|---|---|
| **A stranger with the address:** read, get in | Without the right door key every call gets the same empty answer, the "not found" that browsers know as 404. A door key opens no text | They can load the app's files. Nothing of the owner's is in them | `a_stranger_learns_nothing` (6), the kit |
| **A stranger who uses up the day** | Nothing. Their calls write nothing down, but each one [starts the program](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), and [100,000 a day](https://developers.cloudflare.com/workers/platform/limits/) are free | No news until midnight UTC. It costs nothing, and nothing is lost | `a_stranger_costs_no_row` (6), `used_up_is_said_and_nothing_is_lost` (8) |
| **Somebody who gets the pairing code,** by a photo, over the shoulder or from the clipboard: be the phone | One picture works once, for 5 minutes. Before the yes the Mac sends only `Check`, 32 random bytes sealed to the first phone. The same hello gets the same answer. A different hello ends pairing for both. The six digits come from the whole hello and the Mac's bytes | Somebody who holds the phone's hello back and sends their own gets digits onto the Mac, but the owner's phone stays blank. Never say yes with a blank screen | `a_picture_answers_only_one_hello` (5), `a_picture_works_once`, `only_check_before_the_yes`, `a_second_hello_is_told` (8) |
| **Somebody with the locked phone** | Its lock. A notice says who and what kind of thing, never a word of an issue | Names of agents, and how many things wait. The iPhone can [hide that too](https://support.apple.com/guide/iphone/iph7c3d96bab/ios) | `no_word_of_an_issue_in_a_notice` (12) |
| **Somebody with the unlocked phone** | They are the owner, up to that phone's level. `PhoneOp` lists all that can be asked for, and the Mac looks at the level each time | All of that level. **And at every level they can tell the owner's agents what to do,** by an answer or a comment. Agents work with the owner's rights | `the_phone_can_do_what_is_on_its_list_and_nothing_else`, `each_phone_has_its_own_level` (7) |
| **A lost phone, canceled while it is offline** | From the moment of the press the Mac takes nothing from it. The sealed "canceled" clears it | It keeps its copy until it hears that, and a thief can keep it offline | `cancelling_works_without_internet` (8), "a cancelled phone clears itself" (9) |
| **Two phones, one stolen** | Each has a box and keys of its own. Neither opens the other's frames. Canceling one leaves the other alone | What it did before counts as the owner's, and what it told an agent can't be taken back | `a_frame_for_another_phone_or_the_other_way_is_refused` (5) |
| **An old backup put back:** old mail is done again, a canceled phone returns | The last mail number is in the Keychain too, and the higher one counts. A canceled phone's keys are gone from there. Each frame has a new key, so nothing is locked twice with the same one. A *whole* Mac that was put back can be noticed by its phones, and pairs those again whose mail it may have missed | If the whole Mac was put back to before a phone was canceled, that phone stands in the list again. Its box stays closed, unless the internet was off when it was canceled | `old_mail_does_nothing_after_a_backup_is_put_back`, `a_cancelled_phone_stays_cancelled_after_a_backup_is_put_back` (7) |
| **Cloudflare, or whoever reads what it stores** | The seal. Whoever may change the program can [open its tables](https://developers.cloudflare.com/durable-objects/observability/data-studio/) and finds sealed bytes | What stands above. What was deleted can be [brought back for 30 days](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). If a private key ever gets out, all that was recorded for it [can be opened](https://www.rfc-editor.org/rfc/rfc9180.html#section-9.7.4) | `the_open_head_says_only_what_it_must` (5), a marker word (13) |
| **A carrier that lies:** repeats, swaps, mixes boxes, shows yesterday, or each phone something else | Series and number are sealed in. The phone takes only the next one, or a newer whole from its beginning, even in the same series. In series 0 only `Check` at 1 comes before the yes, then `Place` at 2. The Mac takes only the next piece of mail | Holding back. Two phones can then show different times | `every_order_case_has_its_verdict` (5), the lying copy (13) |
| **Whoever controls the app's address,** by the Cloudflare account, a key for it, or a domain: put up a false app. It could use the phone's keys, read its copy, and write mail as the owner | **Nothing prevents it.** Two-factor sign-in (a second proof beside the password) makes it hard. Each hour the Mac compares the files | What keeps the app on the phone (its *service worker*) looks for a newer version [by itself](https://w3c.github.io/ServiceWorker/#update-algorithm), and the old app can't refuse it. And the Mac says its name when it looks, so it can be shown the right files and the phone false ones. Nobody notices that | `files_that_differ_stop_the_sending` (8) |
| **Whoever controls the phone's network** | `https`, and the seal below it. All of `.dev` stands on [the list](https://hstspreload.org/?domain=dev) of what browsers open only with the lock | They see the address, times and amounts. A phone on which a company or school put its own certificate (what proves an address to a browser) can be shown a false app | `one_changed_bit_anywhere_is_refused` (5) |
| **Apple** | Notices are [locked for the phone](https://www.rfc-editor.org/rfc/rfc8291.html) | It sees when and how many. It makes the phone's system, so whoever has an iPhone trusts it | a marker word (13) |
| **A program or agent on this Mac** | For the board nothing: it runs as the owner. It can write into the database too, so the phone's keys, its level and the carrier's address are in the Keychain, which should ask the owner. We expect that and haven't seen it. Pairing needs the window's key | "Always Allow" by mistake. A program that may see the screen or press keys can read the code and press the yes | `no_agent_can_pair_or_cancel` (8), the Keychain trial (3) |
| **Text in an issue that wants to be a program** | It is drawn as text. The page's policy runs only our own scripts and loads nothing from elsewhere. A link opens outside, after a press | A mistake in our own page: then it could do what a false app can. Words that talk the owner into something | "an issue with a script, a page or a strange link in it stays text" (9) |
| **A broken or hostile package** | Few of them, exact versions, none runs anything while it is installed. What is in the finished files is looked at | One that is bad in the very version that we picked | Task 14, Step 4 |
| **Nobody: the browser's storage is cleared** | A Home Screen app is [left out of the seven-day clearing](https://webkit.org/tracking-prevention/), and asks [to keep its data](https://webkit.org/blog/14403/updates-to-storage-policy/) | The owner clears it or deletes the app. Then the keys and what waits are gone. The app always shows how much waits | "full storage is said in words" (9), the trial (3) |
| **Whoever gets the key for Cloudflare** out of the guided way | It is only in memory, never saved, never in a message | If it gets out, it can put up a false app until it ends. So: the shortest end, and "Delete the key now" | `the_key_is_gone_after_the_last_call` (10c) |

**The other ways** ([Where it runs](../superpowers/plans/2026-12-27-where-it-runs.md)) change who sits in the middle, not the seal. *Supabase* can't hand out the app, so that lies at a second address: Supabase can only hold back, and whoever has the second place can put up a false app. *A server of one's own:* whoever runs it is in Cloudflare's place, and has to keep it mended. *Straight to this Mac:* nobody is in the middle, but now there is a door to the Mac. It has to be the carrier's and never the server's.

**When other people share over the same line** (stages 9f and 9g), a frame is for many. Then a shared key doesn't say who wrote something, so each frame is signed too. That is a wider door, and this file and the attack are done again for it.

## What was missing in the plans

The first five weigh most. The plans say all of it now, and the tests stand there. The task is one of the phone's plan if no other is named.

| | What was missing | What closes it | Task |
|---|---|---|---|
| 1 | When the app's files were changed, the Mac stopped *sending*, but went on *taking* orders | It takes none either. After a sleep or a start it looks at the files before it does any mail. What was done since the last good look is listed, first what went to agents | 8, 11 |
| 2 | What an unlocked phone can do was said only at the two highest levels | One true sentence at each: whoever has the unlocked phone, or the account behind the app, speaks to your agents as you. What agents read says "from the iPhone" | 7, 11 |
| 3 | The door key and the secret in the code stayed the phone's for good. A photo of it was enough to fill the box with rubbish | With the yes the phone gets a second door key and secret, sealed, and the first ones end | 5, 8, 9 |
| 4 | After a backup is put back, question 57 can be another question. A waiting "yes" would have answered that one | Mail says when the thing that it is about came to be. If that doesn't fit, it waits with "Do it" and "Leave it" | 7 |
| 5 | A program that writes another address into the database got the Mac's own door key sent there. It could close boxes, and read no word | The address stands beside that key in the Keychain. So do the app's address and each phone's level and numbers | 8, "Where it runs" 4d |
| 6 | A right is given in a window that the app draws itself. For a phone's level there was no such window | It is chosen there, and until that is built none above "The daily work" can be. "Yes, that's my phone" stays on the page, as approved | 8, 11 |
| 7 | "Canceled" waited nowhere for the internet, and went after 30 days online | It takes the place of the phone's keys in the Keychain, and stays online until the owner takes the phone out of the list. That last part comes with the carrier's own next piece, and no real phone is paired before it is in | 8 |
| 8 | "Nothing new" and "held back" looked the same, and that the Mac is there was said by the carrier | While a phone looks, a sealed step comes every 5 minutes, or as often as the free day allows, and says in how many seconds the next one does. The phone counts them itself, so it doesn't matter whether the two clocks agree. A phone that begins to look gets one at once. The price: it takes that long until the phone says that the Mac is asleep | 8, 9 |
| 9 | "Accept" didn't say *which* finished work the owner saw, and "End the claim" not whose | Both do. "Accept" names the move that brought the issue to its check. If it is another by then, both are shown and nothing is done | 7 |
| 10 | Below the highest level, "Undo" could still reach projects, labels and what agents learned, and a guessed number any old file. "Notices at night" from one phone silenced all | Undo reaches issues only. A file comes only from an issue that this phone has. What is set there on a phone counts for that phone | 7 |
| 11 | How a file is opened. A web page or a picture with a program in it, opened at the app's own address, could run as the app. In the WebKit of 2017 it ran [without the page's policy](https://bugs.webkit.org/show_bug.cgi?id=174883) | Only plain pictures open in the app, judged by their first bytes. A PDF goes to the iPhone's own viewer. Anything else is shown as text or stays on the Mac | 9, 10 |
| 12 | A phone that was put back to an older state uses numbers again | It reads before it sends. What had a number at or below the Mac's, without an answer, waits with "Do it again". Each piece has a random name, so nothing is done twice where the Mac still knows it | 7, 9 |
| 13 | Two Macs with the same keys, after all was copied to a new one. Or a whole Mac that was put back | The new Mac uses none of them: it is set up like the first time, the phones are paired again, and the old Mac stops then. When a Mac was put back, its phones can notice. What waits on them is kept | 7, 8, 9 |
| 14 | A full disk looked like a "no", and then the mail was gone | Mail is let go of only after the database and the Keychain have it | 7, 8 |
| 15 | Mail that can't be opened kept its number, and the real one with that number was dropped | The Mac lets go of that one, and the phone sends its own again | 8 |
| 16 | Mail was sealed but not signed. Whoever once got the Mac's keys could write mail as the phone. [The standard warns of it](https://www.rfc-editor.org/rfc/rfc9180.html#section-9.1.1) | The phone signs each piece with its second key pair | 5 |
| 17 | What a lost phone did, and what to do away from the Mac | "Cancel this phone" lists what came from it. The page says beforehand: from any computer, delete the program at Cloudflare | 10c, 11 |
| 18 | The guide for Cloudflare didn't name two-factor sign-in | It does, in its first step. And: don't stay signed in there on the phone | 10c |
| 19 | An address that is given up while a phone has the app from it. Whoever gets it next can read that phone's copy. So it is with a domain that runs out | Before an address ends, the page names each phone that still stands in the list | 10c, "Where it runs" 7 |
| 20 | A phone that pairs again left its old line in the list, still valid | "Is it in the place of this one?" takes the old one away | 11 |
| 21 | A new key for each frame is what makes a backup harmless for the seal. No test held that, and 9g may use one key for a minute | A test. In 9g that key is never written down | 5, 9g's 1 |
| 22 | How long Apple keeps a notice, and its open label `Topic` | A day at first (Apple [allows 30](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)), and no label | 12 |

**A choice that costs comfort** (Task 9). A phone that is opened **after 30 days** without anything sealed from the Mac **clears its copy, and keeps what waits to be sent.** Any number can be set, or "Never". Without it, a lost phone that is never online again keeps its texts for ever. With it, a long trip with the Mac off ends without a copy. It goes by the phone's own clock, which a thief can set back.

## What nobody documents

The first three are in the trials (Task 3). Until then nothing may count on them.

- **Whether an iPhone's backup holds a Home Screen app's data and keys,** and takes them to another iPhone. [WebKit's source](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/crypto/cocoa/SerializedCryptoKeyWrapCocoa.mm) locks such keys with one in the Keychain and says nothing there of backups. By default, says [Apple](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlocked), such items "migrate to a new device when using encrypted backups". So they may well travel. The web's standard promises only that no script can read a key, [not how it lies on the disk](https://w3c.github.io/webcrypto/#security-developers).
- Whether "Clear History and Website Data" also clears Home Screen apps.
- Whether an app on the Home Screen can hand a PDF to the iPhone. If not, PDFs stay on the Mac.
- Whether a name under `workers.dev` that was given up can go to somebody else.

## What is left over

For the owner, word for word on the page of Task 15.

1. The app on your phone comes from an address on the internet. Whoever gets into the account behind it can put a false app there. That one could read what is on your phone and speak to your agents as you. We make this hard, and look for it every hour. But we can't rule it out, and a careful attacker isn't noticed. So use two-factor sign-in there.
2. Whoever has your unlocked phone is you, until you cancel it. They can also tell your agents what to do, and that can't be taken back.
3. A lost phone keeps what it had. After you canceled it, it clears itself when Nonlinear is next opened on it with internet. It also clears its copy when it is opened after 30 days without a word from your Mac, or what you set, but not what was never sent. A thief can get around both. So erase it with Apple's Find My.
4. Away from your Mac you can't cancel a phone. But you can sign in to the account behind the address from any computer and delete the program there. Keep the account, because nobody says who could get its address then. After that no phone reaches your Mac. A canceled one hears of it only once the program is back.
5. The company in the middle can't read a word. It can see when you use your phone, from where, and how much passes.
6. It can hold messages back. Your phone always shows from when its copy is.
7. A stranger who knows the address can use up the free day. Then nothing new comes to your phone, and nothing you do there reaches your Mac, until midnight UTC. It costs nothing, and nothing is lost.
8. Let nobody see the picture while you pair. Before you say yes, the phone gets only 32 random bytes from the Mac. Wait for all six digits on both screens. If any differ or one screen stays blank, choose "No" and use a new picture.
9. Programs and agents on your Mac work as you. They can read and change your board. One that may press keys can also say yes to a strange phone. If a program wants the keys for your phones, the Mac should ask you (the trials have to show it). Say no if you don't know why.
10. If the app's data on the phone is cleared, what wasn't sent yet is gone. The phone always shows how much that is.
11. The two libraries that lock and unlock say themselves that no outside expert has formally checked them. Both are tested against the standard's own examples, and so is Nonlinear.
12. Somebody who records the locked pieces today, and gets hold of a key one day, can open them then.
13. If your whole Mac was put back from a backup, look at the list of your phones. One that you canceled may stand there again: cancel it once more. The others may have to be paired again.
