# A safe start after a cut-off run

Approved by the owner on 2026-12-25. An addition to the [design of Nonlinear](2026-12-24-nonlinear-design.md).

## What it is for

Nonlinear keeps its data in `nonlinear.db` and the newest changes in a log beside it, `nonlinear.db-wal`. The two belong together. If somebody swaps one of them by hand after a hard stop, SQLite can't tell. The next start mixes the two, and that can't be undone, because it uses up the log.

**Goal:** a damaged mix is refused, a missing log is noticed, and what stood there before such a start can be had back.
**Just as important:** a folder in which nobody changed anything is never refused.
**Not a goal:** telling every wrong pair from a right one. A mix that is sound but wrong goes on, is told, and can be undone.

## How it works

Only at a start, under the folder's lock, before the store opens the database. The usual start after an orderly stop finds no log, or an empty one, and no `server.json`, and nothing below happens.

**Was the last run cut off?** Then the address file `server.json` is still there: an orderly stop takes it away, a hard one can't.

**1. The log is gone or empty.** `nonlinear.db-shm` still says how many entries the log had (`mxFrame`, byte 16) and how many of them are in the database (`nBackfill`, byte 96). A file shorter than 136 bytes says nothing.

- Not all of them are in the database: refused, without changing anything. The words name the ways out: close other programs that have the database open; put `nonlinear.db-wal` back; or, if the database was replaced on purpose or the log is lost for good, move `nonlinear.db-shm` out of the folder as well.
- All of them are, and another program still has the database open: refused until that is closed, because what is saved now would go into a log that nobody can read. (A log that is gone is refused then whatever the numbers say.)
- Otherwise it goes on. If the last run was cut off, step 2 is done, and the owner is told that the newest work may be missing.

**2. Look through it.** If the log has something in it, or as said above: SQLite's `integrity_check`, with the log, without saving anything or putting anything from the log into the database. Damaged: the start is refused, nothing has changed, and no copy is made.

**3. Keep a copy.** If the log has something in it: first the log, then the database, into `before-start/<number>/` in the data folder. The newest 20 are kept, counted in order, not by the clock. If a copy can't be made, the start goes on, and the owner is told that there is none.

**4. Tell the owner.** After a cut-off run there is one of two notices. Each stays until the owner closes it, and a newer one takes the place of an older one of its kind.

- That Nonlinear was cut off the last time it ran, that the database is in order, and the name of the copy.
- That the newest work may be missing, if the log was gone or empty. The other notice never takes its place, however often Nonlinear is cut off after that. This one does take the place of the other, which was about an earlier run.

`before-start/` is no backup and isn't called one: a restore can't use it, because that would leave out the log.

## How something is had back

A start took in a wrong pair that was sound. Stop Nonlinear, then in a new folder put together:

| What was wrong | What gives everything back |
|---|---|
| an older database stood beside the log | the database that was taken away, with the log from the copy |
| an old log stood beside the database | the database from the copy, with the log that was taken away |

The copy alone gives the same mix again.

## Known limits

- A database that already had a fault, even one that a usual start doesn't notice, is refused after a hard stop. Backups refuse it too, and tell the owner.
- After a power cut the numbers in `nonlinear.db-shm` can be old. A start may be refused then that needn't be. The words name the way out. The same after a program that used SQLite's exclusive locking.
- If both `nonlinear.db-wal` and `nonlinear.db-shm` were taken away, or somebody looked into the database after the log was, nothing says how much is missing. The start goes on, and the owner is told that the newest work may be missing.
- If the right file was written over instead of moved, there is nothing to put together with the copy.
- On a disk that can't clone files each copy takes as much room as the database.
- After 20 more cut-off runs a copy is gone. Whatever starts the server again by itself after a crash has to give up after a few tries.

## Approaches

- **Looking, and keeping a copy** (chosen): refuses no untouched folder, needs no change to the database's tables, and most of it exists already.
- **A mark in the database that says which log belongs to it:** tried twice on paper. It refused some honest folders, such as a first start that was cut off, and let some wrong pairs through, because a log doesn't hold every page.
- **A small file beside the database, or the disk's file numbers:** a file more that can be lost or fall behind; the numbers change when a folder is copied to another Mac.
- **Putting the log into the database after every change:** a hard stop can still leave a log.

## What it rests on

- walformat.html 2.1 for the two numbers. The page contradicts itself about where `nBackfill` is; SQLite's source says byte 96. A test holds both, so that a newer SQLite that moves them is noticed.
- howtocorrupt.html 1.2 and 1.4: a database and its log are copied together. 2.2: closing a file drops the locks that a program has on it.
