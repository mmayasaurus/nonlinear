Copies of Nonlinear's database from before a start

There is nothing to do here, unless somebody swapped nonlinear.db or
nonlinear.db-wal in Nonlinear's data folder, moved one of them away, or put an
old one back. The data folder is the one that this folder, before-start, is in.

"The right file" is the one that was taken out of the data folder then, or that
has turned up again. If it was written over, nothing here brings it back. Look
into the folder "backups" then, which is in the data folder too.

If you still have both right files from the same moment, you don't need any of
the folders in here. Go on at WHAT TO DO.


WHAT IS IN HERE

Each folder with a number has the database as it was just before one start:
nonlinear.db, and nonlinear.db-wal with the newest changes, if there were any.
The highest number is the newest.

These aren't backups, so don't restore one. And don't open anything in here with
a database program, not even to look. That changes it.


WHICH FOLDER TO TAKE

The FIRST one that was created after the file was swapped, moved away or put
back. Not the newest: what was done since then is mixed into all later ones. If
it happened more than once, count from the last time that everything was there.

Not every start makes a folder. If Nonlinear had already run between the swap
and the date of that folder, there is none from right after the swap, and the
later ones don't help. And only 20 stay, so the right one may be gone by now.

If nobody knows when it happened, go by trying. If the right file is
nonlinear.db, try it alone first. Then try it with the folders, from the lowest
number up. Leave out those that were created before the right file was last
changed, unless all folders have nearly the same date: then the data folder was
copied, and the dates don't help. It was the wrong one if Nonlinear doesn't
start, or if something is missing that was there before. Look for what was done
last, and also for what was done in the days before that.


WHAT BELONGS TOGETHER

Both files were swapped or moved away:
    both right files, and nothing from a folder

nonlinear.db was swapped:
    the right nonlinear.db,
    and nonlinear.db-wal from the folder, if there is one in it.
    But if Nonlinear had already run in between: the right nonlinear.db alone

nonlinear.db-wal was swapped or moved away, or only a part of it was left:
    nonlinear.db from the folder, and the right nonlinear.db-wal

An old nonlinear.db-wal was put there, and before that there was none:
    nonlinear.db from the folder, alone


WHAT TO DO

1. Stop Nonlinear.
2. If you need a folder from here, copy all of before-start to another place and
   take it from there. In here, each start can take the oldest one away.
3. Make a new folder outside the data folder. Move nonlinear.db,
   nonlinear.db-wal and nonlinear.db-shm out of the data folder into it, as far
   as they are there. Keep it: what was done since the swap is only in there.
4. Copy what belongs together into the data folder. The names have to be
   nonlinear.db and nonlinear.db-wal.
5. Start Nonlinear. It may say that the newest work may be missing. Look whether
   it is there. If it is, you're done.

To try another folder, begin again at 1. Keep everything that you moved out,
each time.

Leave everything else in the data folder where it is. If an agent is turned away
after that, its new key is in keys.json in the data folder. An agent that was
added since the swap has to be added again.
