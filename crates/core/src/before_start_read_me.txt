Copies of Nonlinear's database from before a start

Take your time. Nothing gets worse if you wait, as long as Nonlinear is stopped.

If Nonlinear doesn't start, do what it says. If it sends you here, go straight
to WHAT TO DO.

If Nonlinear starts, and all you want is to go back to a backup, don't do it by
hand. In Nonlinear, open Preferences, choose Backups, press "Look inside" beside
the backup that you want, and then "Go back to this backup…". Nonlinear takes
the attached files from the backup too, and keeps everything as it is now in a
folder beside its data folder. The rest of this text is the way by hand. It is
for when Nonlinear doesn't start, and for when the newest work is in a folder
in here and in no backup.

If it starts, first look whether anything is missing in it. If not, leave
everything as it is. The rest is for when somebody swapped nonlinear.db or
nonlinear.db-wal in Nonlinear's data folder, moved one of them away, or put an
old one back. The data folder is the one that this folder, before-start, is in.

"The right file" is the one that was taken out of the data folder then, or that
has turned up again. If you still have both right files from the same moment,
you don't need any of the folders in here. Go on at WHAT TO DO. Copy those two
at step 4.

If it was written over, look into the folder "backups" in the data folder. Take
nonlinear.db from the newest backup that was created before that, alone. (Don't
go by its name: the time in there is UTC.) Or take what is in the newest folder
in here that was created before that, if it is newer. If it was nonlinear.db-wal
that was written over, try nonlinear.db from the right folder in here too,
alone. Take whichever has more.


WHAT IS IN HERE

Each folder with a number has the database as it was just before one start:
nonlinear.db, and nonlinear.db-wal with the newest changes, if there were any.
The highest number is the newest. Don't open anything in here with a database
program, not even to look. That changes it.


WHICH FOLDER TO TAKE

The FIRST one that was created after the file was swapped, moved away or put
back. Not the newest: what was done since then is mixed into all later ones. If
it happened more than once, count from when the file that you have was taken
away. Only 20 stay, so the right one may be gone by now.

If nobody knows when it happened, go by trying. Leave out the folders that were
created before the right file was last changed. If that file is nonlinear.db,
try it alone first, and then with each folder that is left, from the lowest
number up. If it is nonlinear.db-wal, try from the highest number down. It was
the wrong one if Nonlinear doesn't start, or if something is missing that was
there before. Look for what was done last.


WHAT BELONGS TOGETHER

nonlinear.db was swapped:
    the right nonlinear.db,
    and nonlinear.db-wal from the folder, if there is one in it.
    But if there is no folder from after the swap, or if Nonlinear had already
    run between the swap and the date of the folder: the right nonlinear.db
    alone

nonlinear.db-wal was swapped or moved away, or only a part of it was left:
    nonlinear.db from the folder, and the right nonlinear.db-wal

An old nonlinear.db-wal was put there, and before that there was none:
    nonlinear.db from the folder, alone


WHAT TO DO

This takes Nonlinear back to the moment that the files are from. What was done
since then won't be in it any more. If Nonlinear starts, and that is more than
what you lost, leave everything as it is.

1. Stop Nonlinear. It can run in two ways, also in both at once, so look for
   both:
   - As the app, maybe without a window. Click its icon in the menu bar, which
     looks like an N, and choose "Quit Nonlinear". If you can't see the icon,
     Control-click Nonlinear in the Dock, and choose "Quit". If it asks first,
     choose "Quit". Then wait until the icon is gone, and until a Control-click
     in the Dock no longer shows "Quit". That can take half a minute.
   - As nonlinear-server in a Terminal window. Press Control-C there, and wait
     until it has ended.
   If you find neither, restart the Mac. Look for both again a few minutes
   later: if Nonlinear has come back by itself, quit it as above before you go
   on.
2. If you need a folder from here, copy all of before-start to another place and
   take it from there. In here, each start can take the oldest one away.
3. Make a new folder outside the data folder. Move nonlinear.db,
   nonlinear.db-wal and nonlinear.db-shm out of the data folder into it, as far
   as they are there.
4. Copy what belongs together into the data folder. The names have to be
   nonlinear.db and nonlinear.db-wal.
5. Start Nonlinear. It may say that the newest work may be missing. Look whether
   it is there. If it is, you're done. If Nonlinear sent you here, what came
   after that is gone, and no older folder has it.

If you took nonlinear.db from a backup, and an attached file is missing after
that, look into the folder "backups": the folder "files" in there has the
attached files. If you took it from a second backup folder, the folder "files"
is beside the backups there too, in the folder whose name begins with
nonlinear-backup-. Stop Nonlinear. Move the folder "files" out of the data
folder, if it is there, and keep it: what was attached after that backup may be
only in there. Copy the one from "backups", or from the second folder, into its
place, and start Nonlinear again.

If you took nonlinear.db from a folder in here, do that only if the folder
"files" is gone from the data folder, or empty. If it isn't, leave it where it
is: it may have newer files that no backup has. What is missing then may still
be in "backups". Leave that there too: Nonlinear can't put the two together yet.

To try another folder, begin again at 1. Keep what you moved out, each time. To
undo this, do the same steps with the files that you moved out first.

Apart from that, leave everything else in the data folder where it is. If an
agent is turned away after that, its new key is in keys.json there.
