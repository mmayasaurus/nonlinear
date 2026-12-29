# Where work is saved. Short design and Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everybody chooses where their work lies: on this Mac, in a cloud, in a storage or a database of their own, for how long, for a project, a kind of file or one issue. Nothing of it runs through the people who make Nonlinear, and nothing is lost on the way.

**Architecture:** The board stays one SQLite database on this Mac. A *place* is somewhere that finished things can go: a folder, a storage, a service. The core says which place counts for what; one part saves here first, then there, then compares. The copy in a database is a job that follows the history and writes plain tables somewhere else.

**Tech Stack:** That of 1b and stage 2. New: `object_store` (0.14.3, MIT or Apache-2.0) for S3 and WebDAV, a Postgres client, which is chosen in Task 12.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.5 and 2.10, and what the owner asked for on 2026-12-27. Until the evening of that day this was a part of [Where it runs](2026-12-27-where-it-runs.md), and **the tasks keep their numbers from there.** Conversations are kept by stage 12, its task "keep conversations"; here is the place that they go to.

**In plain words, for the owner:** your work is on your Mac. If you like, a copy of it, or a certain kind of it, also goes to your Google Drive, your iCloud, a storage of your own or a database that you can look into with other programs. You say it once for everything, or for one project, or for one issue, also simply in words to an agent. Each file says where it is.

# The short design

## What you get

- **Where work is saved** (Places), in Preferences. The first is always there: "This Mac". Any number can be added. *(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): sits under **This Mac** in Preferences' grouped left list once Preferences passes six sections, waiting for the owner. Where copies of conversations are saved lives here under "More options"; how long they are kept lives under `AI accounts > More options > Conversations`.)*
- **For each project** one line in sight: "Files that agents make: This Mac". By kind under "More options": files, documents, attachments, conversations, backups. Each has "As for all projects" or a place, and "Also a copy in …".
- **For one issue** "Save to …", or in words to an agent: "put it in my Drive".
- **At each file one quiet line:** "On this Mac", "Going up", "Handed to Google Drive", "In Google Drive", "Couldn't go up: the storage is full".
- **Locked backups** at a place of your own, which open on a new Mac with a page that you printed. You need a way to the place, too: its sign-in, or the file from there.
- **A copy of the board in a database of your own,** always up to date, to read with other programs. Supabase first.
- **Another disk** for Nonlinear's own folder.

**It works when:**

1. A file that goes to a cloud is whole here until that place itself has said that it arrived, also when the internet goes 20 times in between.
2. A backup from a stranger's place opens on a new Mac with the app, the recovery page and the file, which one gets with the sign-in of that place or downloads by hand. One that somebody else made is refused. Of an old one it says number and day.
3. The copy in a database says the same as the board after 300 random changes, and never holds up anybody.
4. Nothing that is marked "Only me", no key and nothing that wasn't ticked is in a copy.
5. "For good" is kept without an end, and stands nowhere as a number.

## What is kept, and for how long

At first your work is kept for good. **Two things aren't.** The backups on this Mac and in the second folder thin out: 24 hourly, 30 daily and 12 monthly ones stay. And whoever turns on "Only in the cloud" has the file no longer on this Mac, but there. Each has "For good", ready numbers and one of one's own. What goes by a time stands in "Trash" with its day before it goes.

| | At first | Who builds it |
|---|---|---|
| Conversations | For good, by Nonlinear's own copy | Stage 12. Their place comes from Task 11b, locked there at first |
| Backups on this Mac and in the second folder | 24 hourly, 30 daily, 12 monthly; or all | 1b, Task 17 |
| Backups at a place | For good | Task 11 |
| Files at a place | For good. Nonlinear takes nothing away there by itself | Task 11c |
| The file here, if it is in a cloud | Stays. It goes only after "Only in the cloud" was turned on, and once that place itself has said that it arrived | Task 11c |
| The log of rights and settings | For good | 9f, Task 2 |
| The trash | Never empties itself | Its own setting |
| What was changed in the copy | As long as it waits | Task 12b |

## The attacks first

| Who | What they could do | What stops it | What stays possible |
|---|---|---|---|
| Whoever has the place of the backups | Read the board | Locked on the Mac first | Taking them away. The local ones stay |
| The same | Put a board of their own there: anybody can lock something for the recovery page | Each backup is signed on this Mac. The other half of that key stands on the recovery page, and what it didn't sign is refused | Nothing known. Without a page (a backup that isn't locked) a new Mac says "Nonlinear can't tell who made this one" |
| The same | Give back an old one as the newest | Each has a number that goes up, inside, under the signature. A Mac that knows a higher one says so. A new Mac asks the online copy, and you can compare with your phone | **On a new Mac with neither, it can't be known.** The page shows day and number and says: "Nonlinear can't know whether a newer one was held back." |
| **An agent that was talked into it** by a page or an issue | Save something private to a folder that others can see | It may use only the places of its project, and each file is a line with its name and place. A new place is the owner's press | What it may save there anyway. Nonlinear can't see with whom a folder is shared |
| Whoever can write in a shared folder | Change a file, so that an agent follows it | What comes back from a place is outside text, and the version from here stays | An agent that follows a marked text anyway |
| Somebody who may write into the copy in a database | Change the board, if that was turned on | Each wish goes through the rights of one key (9e) and says what stood there before | What that key may do |
| Whoever has the database with the copy | Read it all | Nothing. It is there to be read, and the page says so before the press | All of it |
| Whoever gets a key for a storage | Read and empty that storage | The key is in the Keychain, and no agent gets it. Backups and conversations are locked at first | What isn't locked. At Supabase one key opens all storage of the project |

## Choices

**The board in another database**

| Way | What it takes | |
|---|---|---|
| Postgres, Supabase or Turso *as* the board | **More than the others, not less.** About 500 questions in SQLite's own words, 28 tables, a search that only SQLite has (FTS5), and rules that hold because there is one writer. "One agent for each issue" was proven with 200 real programs, on SQLite only. All of that again, and kept up twice. With Turso the words stay, but a write goes to its computer first, so without internet nobody can claim | **No.** Whoever wants it for "always awake" or "many of us" gets that from the home on a server |
| **A copy that is always up to date,** to read: Supabase first, any other Postgres by the same work | A job that follows the history and writes plain tables. Readable there, or it would be of no use | **Yes, decided.** Task 12, after 9e |
| The same in Turso or an SQLite file somewhere else | The same job with another writer at its end: a small piece more | Yes, after the first |
| **Changes in the copy that come back** | Each row that somebody changes becomes a wish, with what stood there before. The home takes it like a call by a program with a key (9e): the same rights, the same rules, a no with its reason. About as much work as the copy, and an attack of its own | **Decided:** a choice, off at first, built when somebody asks. Task 12b |
| **Backups to a place of one's own** | They are made and checked already. Missing: a lock, and sending | **Yes,** first of the three |

**Another folder or drive.** A second disk at the Mac works. **A network drive is a fact, not a rule of ours.** SQLite's makers say "WAL does not work over a network filesystem", and Nonlinear needs WAL so that many can read while one writes. If the drive says so, the start is refused already. What works is offered: backups there, or the home on that very computer. Else: "Use it anyway. It can break the database."

**Where work is saved**

| Place | How | What was read |
|---|---|---|
| This Mac, another disk, a NAS | A folder | |
| **iCloud Drive, Google Drive, Dropbox, OneDrive, Box** *(first for clouds)* | The folder of the company's own Mac app. No sign-in with Nonlinear, no key | Google and Dropbox put it into `~/Library/CloudStorage` by their pages. Files can be there by name only and come down when opened |
| **A storage of one's own that speaks S3** | Address and key, by `object_store` | Cloudflare R2: 10 GB free, but it is turned on by a "checkout flow", and what goes above is billed. Every way here works without a card and without paying, and no first setting ever costs anything; whoever wants to pay a company for more may, after a press that names what is paid for. If R2 asks for a card, a folder or Supabase does without. Supabase: 1 GB free, a file up to 50 MB; its key opens *all* storage of that project |
| Nextcloud and others with WebDAV | The same | |
| GitHub, a connected service | Stage 3; the hub of the plan for tools | |
| "Another cloud…", by **rclone** (MIT), which the owner installs | One run for each file, and never its standing service: whoever reaches that has, by its own page, the same as the owner's Terminal | **Not for Google at first:** rclone's shared sign-in there "is being retired and will stop working during 2026" (its page, read again on 2026-12-28, UTC; it didn't say yet that this has happened). Whether it still works that day or not, nothing new is built on it: each one needs an app of their own registered at Google, and until that is published the sign-in ends each week. **Not for iCloud at first:** it wants the real password of the Apple Account and calls itself experimental. For both the folder is better |

**Two facts.** *The running database* never lies in such a folder: SQLite's makers say that a copy made in the middle of a change can be broken. A copy of it may. *A git repository:* git's own page says "not to use a cloud syncing service to sync any portion of a Git repository, since this can cause corruption". The page says that once, and the owner may do it anyway.

# What only the owner can decide

**Nothing is open.** Decided on 2026-12-27: the copy in one's own database is built, Supabase first. What is changed in it comes back when somebody asks for that, as a choice. Places for a project, a kind of work and one issue. **What only the owner does:** a yes for what leaves this Mac for the first time, with what the attack found (Task 12c).

# What can be set

The first choice is in bold. "Folded" means under "More options". What costs money or gives rights is in sight, also while it is off.

| Setting | Choices | Its sentence | Where | Task |
|---|---|---|---|---|
| Where work is saved | **This Mac** / a place, for all, a project, a kind of file, one issue; "Also a copy in …" | A folder in a cloud: "Whoever can open this folder can read them." | In sight: one line. By kind: folded | 11c |
| Only in the cloud, not on this Mac | **Never** / after a number of days / as soon as it has arrived. Only there for places that say themselves that a file has arrived; for others the reason stands in its place | "Without internet you can't open it then." | Folded | 11c |
| Locked at a place, for each kind of work by itself | Backups and conversations: **locked** / not locked. All others: **not locked** / locked | Not locked: "Whoever has that place can read them." Locked: "Only Nonlinear can open them." | In sight | 11b |
| May agents add places, or take things away there | **No** / Yes, for one or all | "Then an agent decides who gets to see your work." | "What agents may change", in sight | 11e |
| Backups also to | **Nowhere** / a place; **locked** / not locked | "Without the recovery page nobody can open them, you neither." Not locked: "Whoever has that place can read your whole board." | In sight | 11 |
| How long backups stay there | **For good** / a number, or a time | "For good fills it up." | Folded | 11 |
| A copy in my database | **None** / Supabase / another Postgres, with a tick for each kind | "Supabase can read this copy, and so can whoever opens it there." "Conversations can hold keys." | In sight | 12 |
| How often | **As it happens** / each hour / each day / only when I press | | Folded | 12 |
| Changes there come back | **No** / Yes, with the rights of this key | "Whoever can write there can change your board." | In sight | 12b |
| Where the data lies | **This Mac** / another folder | "If that disk is away, Nonlinear can't open." | Folded | 10 |

# The build plan

## Global Constraints

Those of [Where it runs](2026-12-27-where-it-runs.md) hold, above all: every length of time has an end that means "For good" or "Never", which is `None` in the code; a service has its name on a page and says what it does there; a key that opens everything at Supabase is never asked for; what a word means stands behind the little "i". And:

- **Here first.** Nothing is only on its way. What goes to a place is whole on this Mac until that place itself has said that it arrived, and is the same. **To read it back from a folder that a cloud's app keeps in step proves nothing:** it can come from this Mac's own disk.
- **One at a time, held by the database** and not by the order of our calls: a move of the data folder, an upload of one file to one place, a change of the main place. A test begins the second one in the moment in between.
- **Each task that changes the board's tables has a numbered file of its own,** and none opens one that is merged: 10 `folder_moves.sql`, 11 `backups_away.sql`, 11b `places.sql`, 11c `saved.sql`, 12 `copy_out.sql`, 12b `copy_back.sql`.
- **Nothing at a place is ever taken away** but by the owner's press or by a time that the owner chose, and the small file with which a place is tried.
- **What comes back from a place or a copy is outside text.**
- **The running database and a cloud's folder never meet.**
- **Whoever builds a kind of place brings its walk** (stage 2, Task 10b).

## The walks

`Connection` gets `BackupPlace` (Task 11), `Place(PlaceKind)` (11d) and `DatabaseCopy` (12). It is made in stage 13's Task 1 and sorted in stage 2's Task 10b; what changes with it in the same pull request stands in [Where it runs](2026-12-27-where-it-runs.md), "The walks". Chapters of the setup: "Backups" for `backup-place`, "Where your work is saved" for all others. GitHub and connected services as places use the walks of stage 3 and of the plan for tools.

**`place-cloud-app`** (Task 11d), one for iCloud Drive, Google Drive, Dropbox, OneDrive and Box:

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Pick one of those found on this Mac, or "Get the app" | Its folder is there | The app is there, but nobody is signed in to it |
| 2. Pick or make a folder in it. "Whoever can open this folder can read them" | A small file can be written and read | The Mac asks whether Nonlinear may go there. Say yes, or in System Settings |
| 3. Nothing: the small file goes up | The Mac says that it is there, if Task 10a found that it does. Else "Handed to Google Drive" | The app isn't running, or the storage is full |

**`place-storage`** (Task 11d), for Cloudflare R2, Supabase, Backblaze, MinIO, any S3, and WebDAV with a name and password in place of the key:

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Which one. What is free, and from where on it bills | The choice | |
| 2. Make a bucket there, for nothing else | You say so | *R2:* it has to be turned on first, on a page that looks like a purchase |
| 3. Make a key for this bucket; paste address, region, name and key | It answers, and names what the key opens | The address is that of the page and not that of the storage. The page shows how the right one looks |
| 4. Nothing: a small file up, down, compared, taken away | The four calls | The key may only read. Make one that may write, too |

**`place-rclone`** (Task 11d):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Get rclone, if it isn't there | It answers with its version | It lies where Nonlinear doesn't look. Show it the file |
| 2. Set up the cloud in rclone itself, in Terminal | You say so | |
| 3. Pick it from the list | rclone names it | The list is empty: step 2 wasn't finished |
| 4. Nothing: a small file up, down, compared, taken away | The four runs | Its sign-in has ended. Renew it in rclone |

**`backup-place`** (Task 11):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. A folder on another disk or a NAS, or one of my places, or a new one (its walk opens here) | A small file there and back | The disk isn't connected, or can only be read |
| 2. Save or print the recovery page. It says where the backups lie, and that you need the sign-in of that place, too. That sign-in isn't on it | One word from it is typed in | It was closed too soon. "Make a new page" |
| 3. "Back up now" | The backup lies there, and opens with the page | Not enough room. It says how much is missing |

The second folder of 1b, without a lock, stays as it is. It is the first choice in step 1 for whoever wants no recovery page.

**`copy-supabase`** (Task 12):

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. What goes along. "Supabase can read this copy, and so can whoever opens it there" | The ticks | |
| 2. A project for it, best not the one that carries messages | You say so | Two free ones are there already. The same project works, too |
| 3. "Copy the text", *SQL Editor*, paste, *Run* | Step 4 | It was pasted without *Run* |
| 4. *Connect*, "Session pooler", copy the address and paste it. The password in it isn't needed | The user `nonlinear_copy` gets in, sees its own tables and no other | The direct address was taken. It works only with the new kind of internet address |
| 5. Nothing: the first copy | "Up to" is now, and the numbers of both sides are the same | The project is full or paused. It names which |

**`copy-postgres`** (Task 12): steps 1, 3 and 5 are the same; the text goes to whoever looks after that database, and the address comes from them. Most likely: it takes only calls from its own network, or its certificate is made at home, whose fingerprint is then shown for a yes.

## Review Focus

1. **A file is taken away here before it is whole there,** or after it was changed here. Pinned in Task 11c.
2. **A copy holds what it may not:** "Only me", a key, a kind without a tick. Pinned in Tasks 11b and 12.
3. **An agent saves something private where others see it.** Pinned in Task 11e.
4. **The recovery page doesn't open the backup** on the day that it is needed, or a false or old one passes for the newest. Pinned in Task 11.
5. **A change in the copy goes past a rule of the board.** Pinned in Task 12b.

## File Structure

```
docs/copy.md                      what stands in the copy
docs/security/places.md           the table above, with the test for each line
crates/core/src/                  places.rs saved.rs copy_out.rs copy_back.rs backup_lock.rs
crates/core/src/migrations/       the next free numbers: folder_moves.sql backups_away.sql places.sql saved.sql copy_out.sql copy_back.sql
crates/server/src/                backups_away.rs copy_out.rs
crates/server/src/places/         folder.rs cloud_app.rs s3.rs webdav.rs rclone.rs
crates/wire/walks/                place-cloud-app place-storage place-rclone backup-place copy-supabase copy-postgres
supabase/copy.sql                 what one pastes there
web/src/screens/preferences/places/
```

## Order

```
after 1b            10a trials ─┬─ 10 another folder
and stage 2's 5     (sealing)   ├─ 11 backups at a place ─ 11b places ─ 11c saving ─ 11d the kinds, one by one ─ 11e pages and agents ─ 12c
after 9e            ─ 12 the copy ─ 12c      when somebody asks: 12b what comes back
```

Walks wait for stage 2's Task 10b, connected services for the plan for tools, GitHub for stage 3. Nothing here waits for "Where it runs", nor that for this. Only two things come when both are there: one test of Task 12, carrier and copy in one project, and in Task 11 that a new Mac asks the online copy for the last number (after 1b there).

## The way out

The middle column is `away` of each walk.

| What | How one gets out again | If the trial says no, or the work stops here |
|---|---|---|
| Another folder | "Bring it back to this Mac", by the same checked copy | The folder stays where it is today |
| Backups at a place | "Stop": what lies there stays until you delete it there, and still opens with the page | The second folder of 1b is there |
| A place | "Take this place away": files stay there, new ones are saved here, its key goes from the Keychain, and the page leads to where you delete it at the service | After 11c folders work, and with them every cloud that has an app |
| Only in the cloud | "Bring them all back", with how much room that takes | Never on by itself |
| The copy in a database | "Stop": it stays as of that day, and the page shows the text to paste that takes it and its user away | The board isn't touched by it |
| Changes that come back | Off: from then on it is a copy to read | It isn't built until somebody asks |

---

### Task 10a: Trials

**Files:** Create: `docs/notes/places-trial.md`. The first two need no account.

| Question | What the pages say | If it doesn't work |
|---|---|---|
| What does our database do on a network drive of another Mac? | SQLite: WAL doesn't work there | "Use it anyway" goes, and the page says that it can't be opened |
| What does the Mac ask when Nonlinear first writes there? | *Not found* | One sentence before it asks |
| Does the Mac say of a file in `~/Library/CloudStorage` whether it went up, for each of the five? Is it known that one is there by name only? | Apple has such a mark for iCloud. *For the others only people outside of Apple say so* | "Handed to Google Drive" in place of "In Google Drive", and "Only in the cloud" isn't there for that app |
| Does a user of ours for the copy get in through the shared way in, made with a scrambled password? | The form of the name is shown (`user.project`). *Not said for users of one's own* | The direct way, if this Mac has the new kind of address. Else functions with a door of their own, as for the carrier |

- [ ] **Step 1:** Try them. **(owner)** For the last two: an app of a cloud that is signed in, and an empty project at Supabase, with made-up words. Write down what happened. **Commit:** `git commit -m "docs: record what the trials of places showed"`

### Task 10: Another folder or drive

**Files:** Create: `folder_moves.sql`. Modify: `crates/core/src/{home,store}.rs`, `crates/app/src/start.rs`, `web/src/screens/preferences/backups/`. Test: `crates/core/tests/home.rs`. **Interfaces, produces:** table `folder_moves(id, to_folder, began_at, switched_at, ended_at)`, with an index that allows a single open row.

**Nothing that is written during the move is lost.** The big copy is made while everybody goes on working. Then comes a last step, in which the old database is held for writing: what came since is copied, both are compared, `switched_at` is written into the old one, and only then the hold ends. From that moment the old one takes nothing more, because each write asks for that row within its own step, also one by a program that had it open before. Whoever wanted to write meanwhile waits and then writes into the new one. If the last step takes longer than 10 seconds, it lets go, and the next try has less to copy. After three tries the page offers "Hold it until it is done", with how long that will take: no agent can write meanwhile.

- [ ] **Step 1: Write the failing tests:** moving to another folder is a copy that is checked, then a switch, and the old one stays until a yes; an agent and the window write 1,000 times during the move, also between the last copy and the switch, and each write is in the new folder once; a `non` that had the old one open from before can't write there any more; two moves begun at once are one; cut off anywhere there is one whole folder that counts, and the start finds which; the disk is away at the start: "Connect that disk", and nothing new is begun; a network drive is known as one, with SQLite's words, link and day, and what does work; "Use it anyway" does what Task 10a found; a folder that iCloud or another cloud's app keeps in step is no place for the running database: that is said as a fact, with SQLite's words, and a copy there is offered in its place (Task 11).
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, app: keep the data on another disk"`

### Task 11: Backups to a place of one's own

**Waits for** 1b's Task 17 and stage 2's Task 5 (sealing). Its address becomes the first place of Task 11b. **Files:** Create: `crates/server/src/backups_away.rs`, `crates/core/src/backup_lock.rs`, `backups_away.sql`. Modify: `jobs.rs`, the page for backups. Test: `crates/core/tests/backup_lock.rs`, `crates/server/tests/backups_away.rs` with a small stand-in that speaks S3 and can fail. **Interfaces, produces:** `lock(file, slip: &Slip, to: &PublicKey, by: &SigningKey) -> LockedFile`; `unlock(file, page: &RecoveryPage, known: Option<u64>) -> Result<(File, Slip), UnlockError>`, `enum UnlockError { NotOurs, Damaged, Older { this: u64, known: u64 } }`; HPKE of stage 2 in its base mode, in pieces; `Slip { board, number, made_at, pieces: Vec<Hash> }`; `RecoveryPage { key, signed_by, made_at, where_it_lies, what_to_do }`, shown once, to print or save; table `backups_away(number PRIMARY KEY, made_at, sent_at, checked_at)`.

**Who made it.** The lock alone doesn't say: whoever knows the public half can lock something of their own. So the slip lies inside, signed with a key (ECDSA with P-256, as in stage 2) that is only in this Mac's Keychain and whose other half is `signed_by` on the page. No signature, a wrong one, or pieces that aren't those of the slip: refused before a word of it is used. A backup that isn't locked is signed, too. **A new Mac has no such key,** because it is in no backup. So once the board is back there, it makes a key and a page of its own. What was made before still opens with the old page.

**Which is the newest.** `number` goes up with each backup and is never used twice; after coming back it goes on above the highest that is known or lies there. For that it stands in the file's name, too, where it proves nothing. A Mac that knows a higher number says "This is an older one: 398 of 412", and the owner may take it anyway. **A new Mac knows nothing older.** It shows the day and the number and says plainly: "Nonlinear can't know whether a newer one was held back." Two can help: each phone shows number and day of the last backup, to compare; and the online copy keeps them as a small signed line in a place of its own, whose name and door key are worked out from the key on the page. Its address is in the backup. Even then it says "The online copy knows of none newer" and not "This is the newest", because that one could hold something back, too.

**How one gets at it.** The page opens the backup, but not the storage. `where_it_lies` has the service, the address and the folder, and `what_to_do` says: sign in there, or make a new key as in the walk `place-storage`. Or download the newest file with any browser and choose "Open a backup file". The page never holds the key of the storage, and says so.


- [ ] **Step 1: Write the failing tests:** what leaves is locked, and a marker word isn't in it, nor in a file's name; one changed bit, a missing piece, two pieces swapped: each is said; a whole board that somebody else locked with the right public half, with no signature, with their own, or with the slip of a real one: refused, and nothing of it is opened; an older one in place of a newer: named with both numbers where a higher one is known, **and on a new Mac day, number and the sentence that it can't know**; with the online copy there it is asked, and one that lies or is silent makes no old one into the newest; **on a Mac with nothing but the app, the page and a new key for the storage the board comes back,** with its files, and so it does from a file that was downloaded by hand; with the page alone it says what is missing and where one gets it; nothing is sent before the page was saved or "I have it" was pressed; the hourly backup never waits for it, and a day of failures is told; attached files go once; how many stay there, or for how long, is a setting of its own that begins with "For good"; only what we put there is taken away, and only after the newer one was checked; the key for the place is in the Keychain and in no backup.
- [ ] **Step 2: Run, implement, run.** With `object_store`: whatever speaks S3, and WebDAV. A NAS that shows up as a folder can be the second folder already. Not Litestream: it takes over when SQLite folds its log in, and our safe start rests on doing that ourselves. Brings the walk `backup-place`. **Commit:** `git commit -m "core, server: send locked backups to a place of one's own"`

### Task 11b: Core: places

**Files:** Create: `crates/core/src/places.rs`, `places.sql`, `crates/wire/src/places.rs`. Test: `crates/core/tests/places.rs`. **Interfaces, produces:** tables `places(id, name, kind, address, made_at, ended_at)` and `saves(scope, scope_id, kind, place_id, also, locked, PRIMARY KEY(scope, scope_id, kind, place_id))`, with a unique index over `scope, scope_id, kind` where `also` is 0, so there is one main place and any number of others (`scope_id` is an empty text for "all" and never NULL, because SQLite takes two NULLs for different). To choose another main place is one step: the old row ends and the new one begins. **`locked` stands in `saves`, not at the place,** so backups and plain files can lie at the same one. Keys in the Keychain;
```rust
pub enum PlaceKind { ThisMac, Folder, CloudApp(CloudApp), S3, WebDav, GitHub, Tool(i64), Rclone }      pub enum CloudApp { ICloud, GoogleDrive, Dropbox, OneDrive, Box }
pub enum WorkKind { Files, Documents, Attachments, Conversations, Backups }                             // conversations: stage 12 says how long
pub enum SaveFor { All, Project(i64), Issue(String) }
Store::where_to(&self, what: WorkKind, of: &SaveFor) -> Result<Target, CoreError>;                      // Target { main: Goes, also: Vec<Goes>, set_at: SaveFor }, Goes { place: Place, locked: bool }: the nearest one counts
```
- [ ] **Step 1: Write the failing tests:** "This Mac" is always there and can't be taken away; any number of others; the nearest counts, issue before project before all, for each kind by itself, and it says where it was set; a place that ended: its things stay there, new ones are saved here, and the owner is told once; an agent of one project doesn't learn of another one's places; backups and conversations in a cloud are locked at first, and unlocking is a choice with its sentence, for each kind by itself; one place with locked backups and open files has both as they were chosen; after a change what lies there stays as it is, and the page says so; two who choose another main place at the same moment, with a hard stop in between: there is one, never two and never none; something marked "Only me" (9f) that is to go into a folder waits for one press, "Others may be able to open this folder", and each place is a line on the page "Who can see what"; a folder inside of our own data folder is refused; one with a git repository in it, and a repository moved into a cloud's folder, have git's sentence once and go on after a press.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core: places where work is saved, for all, a project or an issue"`

### Task 11c: Saving so that nothing is lost

**Files:** Create: `crates/core/src/saved.rs`, `saved.sql`, `crates/server/src/places/{mod,folder}.rs`. Modify: `jobs.rs`, `files.rs`. Test: `crates/server/tests/saving.rs`. **Interfaces, produces:** table `saved(what, what_id, place_id, version, sha, their_name, locked, state, why, at, PRIMARY KEY(what, what_id, place_id))`; `enum SavedState { OnThisMac, GoingUp, HandedOver, There, CouldntGoUp(Why) }`; `trait PlaceDriver { fn put; fn look; fn get; fn take_away; fn says_arrived(&self) -> bool }`.

**When it is "There".** Only when the place itself says that the file has arrived: a storage by its answer and hash, or by giving it back over the network. A folder that a cloud's app keeps in step can't say that, and what one reads there may come from this Mac's disk. So such a file is `HandedOver`, unless the Mac tells for that folder that it went up (Task 10a). A plain folder that lies inside of such a one counts as one. "Only in the cloud" is offered only where `says_arrived` is true.

**One upload at a time for each file and place.** Its row in `saved` is the turn: whoever sets it to `GoingUp`, in one step and only if it isn't already, may send. A newer version waits for that and goes next. "There" is written only for the version and hash that were sent, so an older one never passes for the newer. After a hard stop the start looks at what lies there before it sends again.

**Before the one here is taken away,** it is moved aside within the same disk, and only then its hash is taken once more and compared with the one that arrived. If it is another one, somebody has changed it since: it goes back to its place, and the new version goes up.


- [ ] **Step 1: Write the failing tests:** it is whole and safe here before the first byte goes; 200 files with 20 breaks of the internet and 20 hard stops: each there once and the same, byte for byte; "There" is said only after the place itself has said that it arrived, by its hash or by giving it back; a cloud's folder whose app is stopped gives each file back at once, and still none is "There" and none is taken away here; two versions of one file, the older upload slowed down until the newer one wants to go: at the end the newer lies there, and the row says so; two who begin the same upload at the same moment: one sends; the Mac is offline for a week: it waits, and says so; the place is full, its key is no longer good, its disk is away: each its sentence, and one line for the owner; something with that name is there already: both stay, the new one with a number, and it is said; somebody changed it there: that is a new version from outside, and ours stays; "Only in the cloud" takes the one here away only after it is "There", on its day, never with "Never", and it comes back when it is opened; it is changed here after the comparison, or in the moment before it goes: the change stays and goes up; a file of 10 GB goes up in pieces and holds nobody up; a link or a name with `../` leads nowhere outside.
- [ ] **Step 2: Run, implement, run.** **Commit:** `git commit -m "core, server: save here first, then there, then compare"`

### Task 11d: The kinds of places

**Files:** Create: `crates/server/src/places/{cloud_app,s3,webdav,rclone}.rs`. Test: `crates/server/tests/places_kinds.rs`, with a stand-in for each. **One kind after the other,** each a pull request of its own: folders of cloud apps, S3 (with Task 11's client), WebDAV, GitHub (after stage 3), connected services (after the plan for tools), rclone last.

- [ ] **Step 1: Write the failing tests:** *cloud apps:* those that are on this Mac are found and offered, with the account's name if the folder has it, and none is asked to sign in; two accounts of one are two places; a file that is there by name only is seen as such and not fetched without need; what Task 10a found decides whether it says "In Google Drive" or "Handed to Google Drive", and whether "Only in the cloud" is there; the app isn't running: "Waiting for Google Drive". *S3:* the same tests against stand-ins for R2, Supabase, Backblaze and MinIO, and where a place gives no checksum, as Supabase, it is read back; the sentence "This key opens all storage of that project" at Supabase; what is free, how full it is if the place tells, and "Cloudflare can bill you above 10 GB" in sight when one adds it, with a press of its own that names what is paid for. *rclone:* found if it is there, else one sentence on how to get it; each file is one run without a shell; its standing service is never started; its own settings file is never read; for Google and iCloud the page offers the folder first and says why.
- [ ] **Step 2: Run, implement, run.** Prices and free parts are looked up again that day, and stand in one table in the code with day and link. Each brings its walk. **Commit,** once for each: `git commit -m "server: save work to <the kind>"`

### Task 11e: The pages, and agents

**Files:** Create: `web/src/screens/preferences/places/`. Modify: `web/src/screens/{project,issue,files}/`, `crates/wire/src/call.rs`, `crates/non/src/`, `brief_parts.rs`. Test: `web/tests/places.spec.ts`, `crates/non/tests/save.rs`. **Interfaces, produces:** `non save FILE [--to PLACE] [--issue ID]`, `non places`; `Op::{SaveTo { file, place, issue }, Places}`.

- [ ] **Step 1: Draw,** and get the owner's yes: `Places`, `AddPlace`, `ProjectSaves`, `IssueSaveTo`, `FileWhere` in its five states.
- [ ] **Step 2: Write the failing tests:** a project has one line in sight, "Files that agents make: This Mac", and by kind under "More options"; an issue has "Save to …"; each file has one quiet line where it is, with "Show in Finder" and "Open there"; "Whoever can open this folder can read them" stands once, where the folder is chosen. **Agents:** the brief names the place and the command in one line, and "put it in my Drive" works by the place's name; an agent saves, reads and changes in its project's places what was saved by Nonlinear, and nothing else there; a new place, a key and taking away are refused with who can do it, unless the owner gave that right; proof names the place; what is read from there is outside text. **In the cloud** (stage 10): what an agent made there goes home as an attachment, and from there to the project's place once the Mac is awake; code stays with GitHub.
- [ ] **Step 3: Run, implement as drawn, run. Then a short attack** by a fresh agent: talk an agent into saving something private where others see it; get at a key; write outside of a place; have a file taken away here that isn't there. **Commit:** `git commit -m "web, non: choose where work is saved, and say where it is"`

### Task 12: A copy in a database of one's own

**Waits for** 9e. **Files:** Create: `crates/core/src/copy_out.rs`, `copy_out.sql`, `supabase/copy.sql`, `crates/server/src/copy_out.rs`, `docs/copy.md`. Test: `crates/server/tests/copy_out.rs` against a real Postgres in CI. **Interfaces, produces:** a schema `nonlinear` with plain tables and names in place of numbers, and a line that says "up to"; `CopyOut { to: CopyTarget, what: Vec<CopyKind>, every: Every }`, `enum Every { AsItHappens, Hour, Day, OnlyWhenIPress }`; `trait CopyWriter { fn begin; fn put; fn end }`, with Postgres first and SQLite's language (Turso, a file) later; `Store::changes_for_copy(since: i64, what: &[CopyKind]) -> CopyStep`.

**At Supabase** it is a switch of its own, apart from the carrier: other tables, another key, and best another project, since free is two and 500 MB each. Before it goes on, one sentence: "Supabase can read this copy, and so can whoever opens it there." The text `copy.sql` makes a user `nonlinear_copy` that may do nothing outside of this schema. Nonlinear made that user's password, and the text has only its scrambled form, because Supabase keeps what is typed there. The password of the project itself is never asked for. It goes over Supabase's shared way in, because the direct one has only the new kind of internet address (IPv6). Supabase's interface for apps doesn't hand the schema out; "Also for my apps there" is a choice of its own, in sight, with rules for rows that let only signed-in people of that project read.

- [ ] **Step 1: Write the failing tests:** after 300 random changes the copy says the same as the board, and the same as one made anew; a change is there within 10 seconds; "up to" and its rows are one step, so a reader never sees half; the database is away or paused for two days: it catches up, and nobody waits; no key, no folder of the Mac, nothing marked "Only me" and nothing that isn't ticked is in it; it touches only its own schema, and refuses one that somebody else filled; its user can read or change nothing else in the project; "Make it anew" puts right what somebody changed there, and a new version does it by itself; its certificate is checked, and one without a lock on the way needs a press; at Supabase with the public key alone nothing of it can be read; 100,000 issues: the page says how much of the 500 MB that takes before it begins; carrier and copy in one project: each can be switched off and taken away without the other.
- [ ] **Step 2: Run, implement, run.** Beside it: "This is a copy. What you change there doesn't come back", until Task 12b. The copy is a line on the page "Who can see what". Brings the walks `copy-supabase` and `copy-postgres`. **Commit:** `git commit -m "core, server: keep a copy in a database of one's own"`

### Task 12b: What is changed in the copy comes back *(when somebody asks for it; a choice, off at first)*

**Files:** Create: `crates/core/src/copy_back.rs`, `copy_back.sql` (which wishes were answered, so that each is done once). Modify: `supabase/copy.sql`, `crates/server/src/copy_out.rs`. Test: `crates/server/tests/copy_back.rs`. **Interfaces, consumes:** a program's key and its rights (9e). **Produces:** in the copy a table `wishes(id, table, row, field, was, wanted, by, at, answer, why)`, filled by a trigger; `Store::take_wish(&Ctx, &Wish) -> WishAnswer`.

- [ ] **Step 1: Write the failing tests:** off, a change there is put right and no wish is made; on, each wish is done once, also after a break, and what the home writes makes none; what stood there before is compared: if it moved on, nothing changes and the answer names both values; a wish may do only what the key's rights allow, and every rule of the board holds: no "Done" without its proof, no claim, nobody's right; a new row becomes an issue, a removed row goes to the trash only with that right; the text of it is outside text for agents, "from my database"; 10,000 at once wait and hold nobody up; the history says by which database user; switched off, what waits stays unanswered and is said.
- [ ] **Step 2: Run, implement, run. Then an attack and a yes of its own.** **Commit:** `git commit -m "core, server: take changes back from the copy"`

### Task 12c: Prove it, attack it, and the yes *(after 11e, and once more after 12)*

**Files:** Create: `docs/security/places.md`, `docs/notes/places-results.md`

- [ ] **Step 1: Prove** the points of "It works when", 20 times each. **Step 2: A fresh agent,** then one of another model family, against stand-ins on this Mac: have something private saved where others see it; get at a key; write outside of a place; have a file taken away here that isn't there; give back an old backup as a new one, or one that they made; read more than its own tables as `nonlinear_copy`; find a marker word of an unticked kind. Each finding: a failing test, the repair, the same attack again.
- [ ] **The guide:** each screen of this plan brought its article when it was built. Now a helper who hasn't seen the code does what each one says, in the test copy, and another reads them for words that a newcomer doesn't know. Each stop is mended, in the article or on the screen, and `scripts/guide-old.sh --strict` finds nothing ([the guide](2026-12-29-the-guide.md), "The rule for every later plan"). For a plan in parts, this is done at the end of each part.
- [ ] **Step 3 (owner): Say yes to one page:** what leaves this Mac now, who can read it, what the attack found, how to stop it. **Commit:** `git commit -m "docs: record what the attack on places found"`

## The screens that have to be drawn

`Places`, `AddPlace`, `ProjectSaves`, `IssueSaveTo`, `FileWhere` in its five states. Backups: another place, the recovery page, coming back on a new Mac. Another folder, with a network drive. The copy with its ticks and its sentence, up to date, behind, and full. What comes back, with a wish that was refused. `WalkFailed` for each walk here.

## What changes in other papers

All but the row for 1b stands there since 2026-12-27.

| Plan | Where | What |
|---|---|---|
| 1b | Task 17 | The second backup folder is a choice in the walk `backup-place` |
| 9f | "Who can see what" | Each place and the copy is a line there |
| 10 | Its Task 6 | What an agent in the cloud made goes home, and from there to the project's place |
| 12 | Keeping conversations | "The cloud part waits for" this plan, Tasks 11b to 11d, and no longer for "Where it runs" |
| 2 | What a phone shows | Number and day of the last backup (Task 11) |
| 13 | Chapter "Where your work is saved" | The walks and settings of this plan |
| The design | 2.10 | A third way for backups: locked, at a place |

## Read for this plan, on 2026-12-27

Pages were read through a tool that sums up, so **read again what a task rests on before it begins.**

- **SQLite:** `sqlite.org/useovernet.html`, `/wal.html`, `/howtocorrupt.html`. **git:** `git-scm.com/docs/gitfaq`. **Litestream:** `litestream.io/how-it-works/`.
- **Clouds:** `support.google.com/drive/answer/12178485`; `help.dropbox.com/installs/macos-support-for-expected-changes`; `rclone.org` with `/drive/`, `/iclouddrive/`, `/s3/` (not to its end), `/rc/`, `/licence/`; `developers.cloudflare.com/r2/pricing/`, `/r2/get-started/`.
- **Supabase,** `supabase.com/docs/guides/`: `storage/s3/authentication`, `storage/s3/compatibility`, `storage/uploads/file-limits`, `database/connecting-to-postgres`, `database/postgres/roles`, `platform/database-size`. **Turso:** `docs.turso.tech/features/embedded-replicas/introduction`.
- **Not found or not read:** where OneDrive and Box put their folders; whether R2 or Backblaze wants a card; Apple's page on the mark for files that went up, whose text our tool didn't get.
