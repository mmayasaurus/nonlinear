Copies of Nonlinear's database from before a start

There is nothing to do here, unless somebody swapped nonlinear.db or
nonlinear.db-wal in Nonlinear's data folder, moved one of them away, or put an
old one back. The data folder is the one that this folder, before-start, is in.


WHAT IS IN HERE

Each folder with a number has the database as it was just before one start:
nonlinear.db, and beside it nonlinear.db-wal with the newest changes. If
nonlinear.db-wal isn't in there, it was gone or empty then.

Nonlinear makes such a folder when it starts after it was cut off, or when
nonlinear.db-wal still has something in it. The date on which the folder was
created says when that was. The highest number is the newest. At most 20 stay:
after that, each new one takes the place of the oldest.

These aren't backups. Don't restore one as if it were.

Don't open anything in here with a database program, not even to look. That can
change it so that it no longer helps. Copy it to another place, and look there.


WHICH FOLDER TO TAKE

The FIRST one that was created after somebody swapped one of the two files, moved
it away or put it back. If that happened more than once, the first time counts.
Not the newest folder: what was done since then is mixed into all later ones.

If Nonlinear had already run again before that folder was created, it doesn't
help, and no later one does. But if it was nonlinear.db that was swapped, the
right one has everything by itself then. (Unless there are 20 folders by now,
and the one you need is gone. Or unless Nonlinear said when it started that the
database couldn't be copied.)

If nobody knows when that was, find out when the right file was last changed,
and leave out all folders that were created before that. If the right file is
nonlinear.db, try it alone first. Then try the folders that are left, from the
lowest number up. It was the wrong one if Nonlinear doesn't start with it, or if
something is missing that was there before.


WHAT BELONGS TOGETHER

The right file is the one that was taken out of the data folder, or that has
turned up again.

nonlinear.db was swapped:
    the right nonlinear.db,
    and nonlinear.db-wal from the folder, if there is one in it

nonlinear.db-wal was swapped for an old one, or only a part of it was left:
    nonlinear.db from the folder,
    and the right nonlinear.db-wal

an old nonlinear.db-wal was put there, and before that there was none:
    nonlinear.db from the folder, alone

nonlinear.db-wal was gone, and has turned up:
    nonlinear.db from the folder,
    and the nonlinear.db-wal that has turned up


WHAT TO DO

1. Stop Nonlinear.
2. Copy this whole folder, before-start, to another place, and take what you need
   from that copy. Each start can take the oldest one away in here.
3. Make a new folder outside the data folder. Move nonlinear.db, nonlinear.db-wal
   and nonlinear.db-shm out of the data folder into it, as far as they are there.
   Keep it: what was done since the file was swapped is only in there.
4. Copy what belongs together into the data folder. The names have to be
   nonlinear.db and nonlinear.db-wal.
5. Start Nonlinear.

Leave everything else in the data folder where it is: the attached files and the
keys are there. If an agent is turned away after that, it has a new key, and that
is in keys.json in the data folder. An agent that was added since the file was
swapped has to be added again.

To try another folder, begin again at 1. Keep what you moved out the first time.
