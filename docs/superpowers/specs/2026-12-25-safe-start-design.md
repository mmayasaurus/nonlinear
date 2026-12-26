# A safe start after a cut-off run

Approved by the owner on 2026-12-25. An addition to the [design of Nonlinear](2026-12-24-nonlinear-design.md).

## What it is for

Nonlinear keeps its data in `nonlinear.db` and the newest changes in a log beside it, `nonlinear.db-wal`. The two belong together. If somebody swaps one of them by hand after a hard stop, SQLite can't tell. The next start mixes the two, and that can't be undone, because it uses up the log.

**Goal:** a damaged mix is refused, a missing log is noticed, and what stood there before such a start can be had back.
**Just as important:** a folder in which nobody changed anything is never refused.
**Not a goal:** telling every wrong pair from a right one. A mix that is sound but wrong goes on, is told, and can be undone.

## How it works

Only at a start, under the folder's lock, before the store opens the database. The usual start after an orderly stop finds no log, or an empty one, and no `server.json`, and nothing below happens.

**Was the last run cut off?** Then the address file `server.json` is still there: an orderly stop takes it away, a hard one can't. If an orderly stop can't take it away either, that is a line in the server's log, because the next start will say that Nonlinear was cut off.

**1. The log is gone or empty.** `nonlinear.db-shm` still says how many entries the log had (`mxFrame`, byte 16) and how many of them are in the database (`nBackfill`, byte 96). A file shorter than 136 bytes says nothing.

- Not all of them are in the database: refused, without changing anything. The words name the ways out: close other programs that have the database open; put `nonlinear.db-wal` back; or, if the database was replaced on purpose or the log is lost for good, move `nonlinear.db-shm` out of the folder as well.
- All of them are, and another program still has the database open: refused until that is closed, because what is saved now would go into a log that nobody can read. (A log that is gone is refused then whatever the numbers say.)
- Otherwise it goes on. If the last run was cut off, steps 2 and 3 are done, and the owner is told that the newest work may be missing.

**2. Count, then look through it.** If the log has something in it, one question comes first: `nonlinear.db-shm`, read before anything was opened, may have counted more entries than SQLite can read from the log. SQLite reads up to the first entry that is damaged or missing and says nothing about the rest. (`PRAGMA wal_checkpoint(NOOP)` on the look's own connection gives that number, without putting anything into the database.) Then the owner is told that the newest work may be missing. A start is never refused for that, because after a power cut the number in `nonlinear.db-shm` can be wrong. An answer below zero means that SQLite can't say it, because another program is just writing that file. That, or no answer at all, is no sign that something is missing, and only a line in the server's log.

After that, and as said above if there is no log: SQLite's `integrity_check`, with the log, without saving anything or putting anything from the log into the database. Damaged: the start is refused, the database and its log are as they were, and no copy is made. The words name the ways out, and what gives the most comes first: put back what was there. If nobody has that any more, or nobody swapped anything, take what was created last of the newest copy and the newest backup, by the steps in the text beside the copies. If that text isn't there, the refusal says in one sentence how to put a backup in by hand, or a copy if there is no backup. Nothing restores a backup for people yet, so no message says to. The refusal for a database that is gone, and the notice when a backup finds damage, end with the same words. All of them look first what there is, and point to nothing else. If there is neither a backup on this Mac nor a copy, they say so, and what is left: to keep the files, because they may be all that is left of the work, and to take the newest backup from a second backup folder, if the owner ever chose one. Without that, the next start begins with an empty database, without issues and agents, and doesn't say so.

**What has to be told is written down first.** The look changes what it was seen from: SQLite begins `nonlinear.db-shm` anew for whoever is first to open it. A start that is refused or cut off after that would take what it found with it. So as soon as it is known, before the rest of the look can refuse the start, that the newest work may be missing goes into `before-start/to-tell.json`: for each time when it was found, what was wrong with the log, and the number of the copy once there is one. That the end of the log is missing is written down although an older loss still is, because no later start can find it again. If the log is gone, the next start finds the same. No path is in it, and nothing of the owner's.

A start that finds this file tells it, whatever its own look says: after one that was refused or cut off, after an upgrade that was followed by a refusal, and after a run that never could tell it before it stopped. It is taken away once the notice is in the database itself, and by nothing else. As long as the notice is only in the log, it can get lost like the log that it is about. So all of the log is put into the database first. If somebody who reads keeps some of it out, the file stays, and the regular jobs try again. If it can't be written, that is a line in the server's log, and the start goes on. As long as it is there, the next starts read it again. A loss that already has a notice with the same time isn't told again, whether that notice is still open or the owner has closed it. If it can't be read, it still says that there is something to tell.

**3. Keep a copy.** If the log has something in it: first the log, then the database, into `before-start/<number>/` in the data folder. If the start goes on although the last run was cut off and its log is gone or empty: the database alone. Should that log turn up later, it fits only the database as it was before this start, not the one that people went on with, and not a backup.

The folder's lock keeps only Nonlinear out. If another program saves between the two copies and puts the log into the database, an older log and a newer database would be together, and SQLite would find nothing wrong with that. So what shows that a file has changed (its number on the disk, its length and the time of its last change) is read before the first copy and again after the second. If it isn't the same, both are copied again, 5 times at most with a tenth of a second between them. After that there is no copy, for the reason that another program is just saving.

Each copy has a small hidden file, `.made-by-nonlinear`, which says that Nonlinear made it, and its number. Only a folder that has that number for its own name counts as a copy: as the newest one that may still be the same, among the newest 20, and when older ones are taken away. Any other folder in there is somebody's own, and may be the only database that they have left. It stays for good, and only its number isn't used again. Until a copy is whole, its name is a fixed beginning with 32 letters and digits at random after it, and only what has such a name is cleared as left behind by a hard stop. If anything else is in one of these folders, it stays too.

The newest 20 are kept, whichever of the two they are, counted in order, not by the clock. If the newest copy is still the same as what is there and no run has begun since it was made, no other is made. So a start that is refused later, however often it is tried, uses up only one. That a run has begun shows by `server.json`, which is newer than the copy then. The two files alone don't say it: what a run saves can all be in a log that somebody took away, and people look for the right copy by its date. If the times leave a doubt, a new copy is made. If a copy can't be made, the start goes on, and the reason is a line in the server's log, without a path. After a cut-off run the owner is told too that there is none.

**4. Tell the owner.** After a cut-off run there is one of two notices. Each stays until the owner closes it, and a newer one takes the place of an older one of its kind.

- That Nonlinear was cut off the last time it ran, and that the database is in order. It says the same each time, so one that is still open stays as it is. If there couldn't be a copy, it also says what to do if somebody swapped `nonlinear.db` and the right one turns up: it goes back alone. The log was used up with the wrong one, so what was only in there is gone.
- That the newest work may be missing, if the log was gone or empty, or its end was missing or couldn't be read. The other notice never takes its place, however often Nonlinear is cut off after that. This one does take the place of the other, which was about an earlier run. Each time it is about other work, from another day. So the newer one closes the one that is still open, has its own time, and says how often it was: "This is the second time since you last closed this notice."
  It also names the earlier times: "It also happened on 24 December at 10:12. Look for what was done last before each of them." Otherwise a false alarm would hide a real loss: what was done last before that is there, so the owner closes the notice, and nothing says any more that there was another one, or when. The text beside the copies asks for exactly that date. The three newest are named, and always the first one: "…, and 2 times before that, first on 20 December at 08:30". Each time has a notice of its own in the database, also one that no run could tell while it was the newest, and later notices go by those.

If telling fails, because another program is in the middle of saving or the disk is full, that is one line in the server's log, and the regular jobs try again until it has worked once. That work may be missing is still written down if they never get there, and the next start tells it.

Everything else begins only after that: calls are answered, the regular jobs run and the files where agents work are watched once the start has worked and the owner was told. A start that is refused begins none of it. If telling fails, they begin all the same. What was found is written down, and an agent whose files nobody watches could lose its issue. When Nonlinear stops, nothing is saved any more once the log is put into the database, not even by a round that is still in the middle of something. So a round can't begin a new log, which the next start would find.

Both point to `before-start/READ ME.txt` if it is there. The first one also when this start couldn't make a copy: the ones from earlier starts are explained there too. The second one doesn't then. Every copy that is there is older than the log that is gone, so none of them fits it, and the notice says so. It only points there for a file from one of the earlier times. Neither names a copy by its number: after one more cut-off run the newest one is the wrong one, and what it gives back looks fine and lacks something.

The server's log has a line with what was found and the name of the copy, also after an orderly stop. Then it is the only word about it: if somebody was reading while Nonlinear stopped, or if it was cut off in the middle of stopping, a log stays, and there is a copy of it like of any other, but no notice.

`before-start/` is no backup and isn't called one. A restore refuses a copy that has a log, because it would leave that out. It would take one of the database alone: that is sound, and the owner has been told what may be missing in it. Like everything in the data folder, what Nonlinear does there is no sign that an agent is at work, also if the data folder is inside the agent's worktree.

## How something is had back

One place says it for people: `before-start/READ ME.txt`. It is written together with a copy, only if nothing with that name is there, because somebody may have written into it, and nothing ever takes it away. A file that gets that name while it is being written stays as well. What a hard stop left half written there is cleared before the next copy. If it can't be written, that is a line in the server's log. A test does what it says, word for word.

**Whether at all:** if Nonlinear doesn't start, nobody can look what is missing. So the text sends whoever comes from a refusal straight to its steps. Everybody else it asks first whether anything is missing. A file that was swapped doesn't mean that: a log can have everything that an older database lacks. What it says takes Nonlinear back to the moment that the files are from, and what was done since then is no longer in it. That can be more than what comes back, so it says that before the steps. Everything stays in the folder that the files were moved to, and the same steps with those files undo it.

**Which copy:** the first one that was created after the file was swapped, moved away or put back, from the start that came after that. In every later one, what was done since is mixed in. The date on which its folder was created says when that was. If files were swapped more than once, it counts from when the file that has turned up was taken away. If there is none from after the swap, or if Nonlinear had already run again before that date, there was no log at the start after the swap, and no copy helps: `nonlinear.db` goes back alone. An older copy would start, look fine and lack something.

If nobody knows when the file was swapped, whatever is older than the last change of the right file is left out, and the others are tried. With the right `nonlinear.db`, first alone, and then from the lowest number up. With the right `nonlinear.db-wal`, from the highest number down: a database that is too old for that log often looks fine, because what was done last is in the log, and what is missing is from days ago. One that is too new mostly doesn't start. So people get to the right one before any that is too old, even if the dates are lost. A wrong one that they do get to shows: Nonlinear doesn't start, or what was done last is missing.

| What was wrong | What gives everything back |
|---|---|
| both files were swapped or moved out at the same moment, as when somebody puts a backup in by hand | both right files. No copy is needed. The text says this before all the rest, and with "from the same moment": two right files from different days don't fit each other |
| an older database stood beside the log | the database that was taken away, with the log from the copy |
| an older database was put there after an orderly stop | the database that was taken away, alone. There is no copy from that start, because there was no log |
| an old log stood beside the database, or only a part of the right one | the database from the copy, with the right log |
| an old log was put there after an orderly stop | the database from the copy, alone |
| the log was gone, and has turned up | the database from the copy, with that log |

**How it gets back into use:** Nonlinear is stopped. The text says how, and to restart the Mac if nobody finds the window that it runs in: nothing starts it again by itself today. Where the data folder is it can't say, because whoever starts Nonlinear chooses that. `nonlinear.db`, `nonlinear.db-wal` and `nonlinear.db-shm` are moved out of the data folder and kept, because only they have what was done since. Copies of the right two are put there, and Nonlinear is started. Attached files and keys stay where they are. An agent's key stays the same, unless the database that was there meanwhile didn't know that agent. Then it gets a new one, which is in `keys.json`. If `server.json` is still there from the last cut-off run and no log belongs there, Nonlinear says after that that the newest work may be missing, although it is there.

## Known limits

- A database that already had a fault, even one that a usual start doesn't notice, is refused after a hard stop. Backups refuse it too, and tell the owner.
- After a power cut the numbers in `nonlinear.db-shm` can be old. A start may be refused then that needn't be. The words name the way out. The same after a program that used SQLite's exclusive locking.
- If both `nonlinear.db-wal` and `nonlinear.db-shm` were taken away, or somebody looked into the database after the log was, nothing says how much is missing, or whether anything is: another program that opened the database after a hard stop, and closed it, leaves the same. The notice says so too. The start goes on, keeps the database as it was, and the owner is told that the newest work may be missing. Without `server.json`, as after an orderly stop that left a log or was itself cut off, not even that is noticed, and there is no copy.
- An older log that is put back after an orderly stop is taken for one that belongs there. Newer work can be missing then, and only the server's log says that there was a log. The database as it was is in the copy.
- How often it was can be wrong by one. Too high if the owner had closed the older notice, and that was only in the log that got lost. Too low if no run could tell either of two losses, the log was gone the second time, and there is no copy from one of them. In each of these cases there is a notice, and if it says one too few, it has the time of the newer one.
- A hard stop in the moment between opening the database and writing that down still makes the next start forget that the end of the log was missing. So does a start that is refused because the database is so damaged that SQLite can't even read which tables there are: then it can't count either.
- If the end of the log was missing, the start was refused for another reason, and both right files are put back after that, the owner is told that the newest work may be missing although it is there.
- If the right file was written over instead of moved, what was only in there is gone. For `nonlinear.db` a backup helps, or the newest copy from before that, if it is newer. For `nonlinear.db-wal` it is the database from the copy, alone: that has everything from before the last orderly stop, and a backup can be older. The text says to try both and take whichever has more.
- If somebody reads while SQLite puts the log into the database, it leaves out each page that has changed again since. Until the next time, `nonlinear.db` alone is half old and half new, and whole only together with its log. If the log gets lost just then, the start is mostly refused, because the database is damaged without it. What helps then is the newest copy in `before-start/`, both files of it: it is from the start of the run that was cut off, unless there was no log at that start. If a backup is newer, or there is no copy, it is the backup. The refusal says so. A `nonlinear.db` that was taken from a running Nonlinear, or after a hard stop, can be like that too. Then it doesn't start alone, and people who go by trying see that.
- On a disk that can't clone files each copy takes as much room as the database.
- If a key file is missing, a start makes new keys, and with that it changes the log. If it is refused after that, the next try keeps another copy.
- Some ways of copying the whole data folder, such as `cp -R`, give all copies a new date. Then nobody can go by the dates any more, only by trying.
- After 20 more cut-off runs a copy is gone. Whatever starts the server again by itself after a crash has to give up after a few tries.

## Approaches

- **Looking, and keeping a copy** (chosen): refuses no untouched folder, needs no change to the database's tables, and most of it exists already.
- **A mark in the database that says which log belongs to it:** tried twice on paper. It refused some honest folders, such as a first start that was cut off, and let some wrong pairs through, because a log doesn't hold every page.
- **A small file beside the database, or the disk's file numbers:** a file more that can be lost or fall behind; the numbers change when a folder is copied to another Mac.
- **Putting the log into the database after every change:** a hard stop can still leave a log.

## What it rests on

- walformat.html 2.1 for the two numbers. The page contradicts itself about where `nBackfill` is; SQLite's source says byte 96. A test holds both, so that a newer SQLite that moves them is noticed.
- howtocorrupt.html 1.2 and 1.4: a database and its log are copied together. 2.2: closing a file drops the locks that a program has on it.
