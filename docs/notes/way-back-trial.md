# Keeping a work folder

29 December 2026. All folders were made for the tests. No chat ran. No
file was put back over another.

## What was tried

- In a local Git repository a tracked file grew from five bytes to
  52,428,801 bytes. Its next entry said how big it was and had no old
  hash. The previous state still had the five bytes. A replacement with
  the old modification time was read too.
- A folder became a file. A name changed only in capitals. Both lists
  kept the names as they stood at the time. Neither of the two disks
  here distinguished names by case.
- A private `.env` and a file open to others were both kept privately.
  Two files with the same six bytes and different permissions counted
  as six bytes. Each kept its own permissions in the list.
- A real submodule, a filter, Git LFS, CRLF, both index marks, a local
  fetch with pruning and Git's cleanup were tried. LFS had a pointer in
  Git. The copy had the working file. The test programs set up to report
  a filter, a file watcher or a hook running during a save reported none.
- Git ignored a folder with 1,001 files. It was named once with the
  count. With a broken Git file the list reported no answer and the
  files were kept. One file at a limit of one was kept too.
- A writer changed a file between the ordinary copy and the second
  read. It took two copies. A writer that changed it every time got
  three tries and an entry saying it was being written.
- Two keepers started together with the same clock reading. The same
  list got one number. A change at that same time got the next number.
- With the source and the data folder on different disks, keeping one
  six-byte file took 128 ms and, on a second run, 535 ms. This used the
  ordinary copy path.
- A full SQLite database and an obstruction where a copy should go
  left the earlier state readable. An older backup brought both lists
  and files along. An unreadable copy left the files in the folder
  named in the notice. A link replacing a copy was refused. Cancelling
  left the originals in place.
- The backup restore tests ran with `GO_BACK_STOPS=300` and at each
  named step. The test folder included a list newer than the backup.
  At each named step the list and its file survived the stop.

## What the numbers mean

The defaults ask before more than 20,000 files or 2 GiB. Each file over
50 MiB is named separately. The wait before a turn is 20 seconds. The
test for a missed deadline used a wait of zero. No turn was started.
The ordinary tests skip waiting for the disk to finish writes. Run the
timing test by itself so that it waits for the disk.

### a_turn_with_nothing_changed_adds_under_a_second

The bound is under one second with 50,000 unchanged files on a quiet
Mac. The release test used a local repository on the test volume, with
100 folders of 500 small files. It allowed the large folder and set no
deadline. The Mac was shared. These timings include waiting for writes.

All times below are in seconds. The first two runs missed the bound.
The third run checked the saved copies while reading the work folder.
The three repeats used that same approach after the second review.
The final run on 30 December also checked for a restore during a scan
that found no changes.

| Run | First save | Unchanged | 50 edits | Read every file |
| --- | ---: | ---: | ---: | ---: |
| Check the path of each copy | 358.421 | 1.534 | 1.053 | 281.536 |
| Open each folder of copies once | 480.042 | 3.202 | 2.774 | 469.223 |
| Check both folders at once | 148.792 | 0.234 | 0.476 | 169.718 |
| Repeat 1 | 293.455 | 0.611 | 0.978 | 276.492 |
| Repeat 2 | 229.133 | 0.391 | 0.796 | 260.533 |
| Repeat 3 | 359.958 | 0.634 | 3.480 | 498.686 |
| Final check | 228.417 | 0.233 | 4.737 | 299.819 |
| After the merge, release | 331.861 | 2.325 | 0.552 | 536.975 |
| After the review, release | 231.552 | 0.445 | 0.684 | 272.692 |
| After the review, debug | 265.165 | 0.862 | 5.048 | 305.370 |
| Pull request review, release | 1166.413 | 10.827 | 1.420 | 2017.533 |
| Same release build again | 231.447 | 0.680 | 1.702 | 207.790 |

The run after the merge missed the bound. For the two runs after the
review, the test set the scan clock three seconds ahead after creating
the files, so their times were outside the two-second margin. The times
in the table include the actual wait for the disk. The first saves
varied too much to say how much of the difference came from the code.
Repeat on a quiet Mac with
`cargo test --release --locked -p nonlinear-server -j 4 --test states_keep -- --ignored --nocapture --test-threads=1 a_turn_with_nothing_changed_adds_under_a_second`.

## Second review

A Finder lock on the source also locked a clone on this Mac. An ordinary
copy kept the original locked, left no unfinished file and was private
to the owner. Keeping the six-byte file across disks took 86 ms and then
13 ms on the two repeats.

Two saves with a reused number survived going back to a backup. A test
filled the 32 MiB note for going back. The saved files stayed in the
previous data folder. Moving that folder away made the list incomplete.
Moving it back made the file available again.

The plan starts the first save in the background when a chat gets its
folder. A turn can still wait up to 20 seconds for its own save, then
start with a message that there is no way back for that turn.

## Changes during a scan

The first run for the pull request missed the one-second bound. The
same test passed on the next run. Neither run timed the individual steps.

In a release run with 50,000 files, the longest time from reading a
file's marks to reusing its saved copy was 231.5 ms without edits and
502.9 ms with 50 edits. The latter included 43.4 ms of scanning left,
6.0 ms for Git, 46.3 ms to finish checking the previous state and count
the files, and 407.1 ms in the file loop, including 394.7 ms copying
50 files. These are observations, not upper bounds. A file replaced
during the Git question kept its old contents in that state. The next
save picked up the replacement.

Checking all 50,000 names again with each parent open took 186, 147
and 145 ms with `fstatat`. Opening and checking each file took 1,085 ms.
Both cost more than the 100 ms allowed for a second look.

## One full flush per state

These release runs used the Mac's internal APFS disk, 500 small files
per folder, with disk waits on and the turn deadline off. Times are in
seconds. The unchanged save used the marks from the first save.

| Run | 2,000 first | 2,000 unchanged | 50,000 first | 50,000 unchanged |
| --- | ---: | ---: | ---: | ---: |
| Before | 17.993 | 0.014 | 639.516 | 0.763 |
| One flush | 0.980 | 0.013 | 34.610 | 0.330 |
| One flush, repeat | 11.291 | 0.053 | 340.053 | 0.578 |
| One flush, final check | 1.386 | 0.024 | 28.817 | 0.295 |

The repeat missed the first trial limit of 60 seconds for 50,000 files.
Reading every file again after 50 edits took 36.349, 102.584 and 27.918
seconds in the three runs. The first-save test allows 20 seconds per 2,000 files.
The wait before a turn stays at 20 seconds for the whole folder.

## Still to try

Use throwaway disk images for a case-sensitive disk, a disk without
cloning, and a genuinely full disk. Run out of space while writing a
file, giving it its name, saving the list, committing the database and
bringing the files along with an older backup. Check that no unfinished
state appears, that every earlier copy is readable, and that the notice
names the folder left behind. A database size limit tests only the
database part of this.

The two keepers were direct calls. Two actual chats, message hooks and
the turn that starts after a timeout need their callers. Putting files
back and undoing that step are separate work.
