Database copies saved before Nonlinear started

You can take your time as long as Nonlinear stays closed.

If Nonlinear doesn't start, do what it says. If it sends you here, go straight
to WHAT TO DO.

If Nonlinear starts and you only need to restore a backup, use the app. In
Nonlinear, open Settings, choose Backups, press "Preview backup" beside the
backup that you want, and then "Restore this backup…". Nonlinear also restores
attachments and keeps all your current data in a folder next to its data
folder. Use the manual steps below if Nonlinear won’t start or your latest
work is here but missing from every backup.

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

If you want to begin in a new folder with a backup, as on another Mac, go to IN
A NEW FOLDER at the end.


WHAT IS IN HERE

Each folder with a number has the database as it was just before one start:
nonlinear.db, and nonlinear.db-wal with the newest changes, if there were any.
The highest number is the newest. Don't open anything in here with a database
program, not even to look. That changes it.

A file whose name begins with before-upgrade- is a copy from before an update.
It is in the data folder and already has the changes from the log in it.
Never put nonlinear.db-wal beside that copy or a backup. If a missing log turns
up, use WHICH FOLDER TO TAKE below.

Nonlinear clears unfinished update copies when it starts or needs room to
update. If there isn't enough room for the update, free up space on the disk
and try again. Keep the copies and backups.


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
   If Nonlinear says work may be missing, check the last messages in your
   chats too.
   If the last words of a chat couldn't be saved, these copies won't have them
   either.
   Close any other program that has the database open, even if the file has
   since been replaced.
2. If you need a folder from here, copy all of before-start to another place and
   take it from there. In here, each start can take the oldest one away.
3. Make a new folder outside the data folder. Move nonlinear.db,
   nonlinear.db-wal, nonlinear.db-shm and stopped out of the data folder into it,
   as far as they are there. Leave stopped with the old database. Leave the
   folder "chats" where it is. A new chat never takes a folder it finds there.
   A fresh backup leaves chat folders alone, even if the trash was being emptied.
4. Copy what belongs together into the data folder. The names have to be
   nonlinear.db and nonlinear.db-wal.
5. Start Nonlinear. It may say that the newest work may be missing. Look whether
   it is there. If it is, you're done. If Nonlinear sent you here, what came
   after that is gone, and no older folder has it.

If you took nonlinear.db from a backup, Nonlinear shows the time of the last
change in that backup. All claims have ended. Each agent must sign on again
before resuming work. Memory and rule files are off in chats. Ask before saving
memories is set to Always. To change these settings, open
Settings > Chats and memory > Memory and rule files.
Project permissions are reset to “Ask me before anything”.

If an attached file is missing after that, look into the folder "backups": the
folder "files" in there has the attached files. It also contains chat files.
If you took it from a second backup folder, the folder "files" is beside the
backups there too, in the folder whose name begins with nonlinear-backup-. Stop
Nonlinear. Move the folder "files" out of the data folder, if it is there, and
keep it: what was attached after that backup may be only in there. Copy the one
from "backups", or from the second folder, into its place, and start Nonlinear
again.

If you took nonlinear.db from a folder in here, do that only if the folder
"files" is gone from the data folder, or empty. If it isn't, leave it where it
is: it may have newer files that no backup has. What is missing then may still
be in "backups". Leave that there too. The next backup looks for missing
files there and puts back good copies. Whenever a backup replaces a damaged
file, it keeps the old copy in "damaged" inside "files" in the data folder, and
leaves it there for you until you move it to the Trash or remove the file for
good.

With a nonlinear.db from a folder in here, Nonlinear goes on without a notice as
if nothing had happened since then: agents that you have retired can be back,
what you removed for good can be there again, and a new issue can get an ID that
another one had.

Don’t empty Trash in Nonlinear until you’re sure you want to keep the restored
data. The attached files are all in the one folder "files", whichever
nonlinear.db is beside it. One that you remove for good now can be missing
later, if you go back to what you moved out.

To try another folder, begin again at 1. Keep what you moved out, each time. To
undo this, do the same steps with the files that you moved out first. If you
moved out the folder "files" too, change it back in the same way.

Leave the folder "states" in place. It holds copies of work folders.
When Nonlinear starts, it clears unfinished copies in states/files/tmp.
It also clears what it made in the folder "scratch" for a moment. Whatever
else is in there stays.

Apart from that, leave everything else in the data folder where it is. If an
agent is turned away after that, its new key is in keys.json there.


IN A NEW FOLDER

This is for another Mac, or for when the data folder is gone. It takes nothing
but a backup, so what was done after that isn't in it.

A backup has the lists of saved work folders. Their files are in "states" in
the original data folder. Keep that folder if you still have it.

The backups are in the folder "backups" of the data folder, and in the second
backup folder, in the folder whose name begins with nonlinear-backup-. If
there are several folders, use the newest one that contains a backup. The name
gives the creation time. Folders without a time are older.

Each backup folder is named for the time it was created. Sort the folders by
name. The last one starting with a year is the newest. Skip folders ending in
.partial. Those backups are incomplete.

1. Quit Nonlinear, if it runs. Click its icon in the menu bar, which looks like
   an N, choose "Quit Nonlinear", and wait until the icon is gone. If it runs in
   a Terminal window, press Control-C there, and wait until it has ended.
2. The data folder of the app is called Nonlinear. To see where it belongs,
   press Shift-Command-G in the Finder and enter:
   ~/Library/Application Support
   If there is a folder Nonlinear there already, give it another name and keep
   it. Then make a new, empty folder that is called Nonlinear.
3. Copy nonlinear.db from the newest backup into the new folder. Nothing else
   from that backup is needed.
4. Find the "files" folder next to the backups. Copy the entire folder into
   the new data folder. It contains your attachments under names only
   Nonlinear recognizes. It also contains chat files.
5. Start Nonlinear and check for your issues. If issues are missing, try the
   previous backup or an older folder. The database may have been empty when
   the backup was made. Open an attached file. If one is missing, stop
   Nonlinear and do step 4 again.
6. If Nonlinear reports that the second backup folder is missing, select it
   again. That makes a new folder beside the old one.

Leave the backups where they are. Each agent gets a new key automatically.
