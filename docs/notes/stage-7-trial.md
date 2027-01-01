# The editor for pages: what a trial showed

**The decision: Milkdown's `kit`, version 7.28.1, with menus of our own.** All 60 notes come back byte for byte if nothing was changed. If one word is changed, only that word changes, or in a few cases its own piece. For that it needs a part of our own beside it, about 600 lines, because Milkdown alone writes a whole list or table anew. While somebody typed for ten minutes and a script sent the whole page every 20 seconds, nothing was lost, nothing came twice, and the cursor never jumped, in Japanese too.

**That part of our own is where the faults were.** The last checks found two bad ones that all runs before had missed: words that came twice, and a long page that got another form. Both are mended and tried again (points 1 and 2 below). So these lines need their tests by chance from the first day.

**One thing failed: a page of 1 MB.** It opens in 2 seconds, not in half of one, and each key takes 40 to 80 ms. Up to 250 KB and 5,000 pieces it is quick. That is about 40,000 words. The plan has the lower number now.

**What nobody has tried yet is listening to it.** VoiceOver, dictation, the Mac's spelling help and a real Japanese keyboard need a person. It takes ten minutes, see below.

Tried on 2026-12-29 on a busy Mac, in Playwright's WebKit and Chromium, with a page built as ours is and under the policy that our server sends. Not in the app's own window. The trial's code was rough and isn't in the repository. A copy of its main parts is kept with the notes of the project. Nobody needs it to build the editor: Tasks 7 and 8 of the plan say in words what it did. The test pages are: `web/tests/notes/`, and `web/tests/notes.json` says what each is for.

## The questions of the plan

| Question | Answer | What was done, and what came out | For the plan |
|---|---|---|---|
| **Does every note come back byte for byte?** | **Yes, 60 of 60** | Opened and given back, in both browsers and without one. Milkdown does this by itself. Windows line ends, a missing last line end and a mark at the start stay too | A test in Task 7 |
| **One word changed: does only that piece change?** | **Yes, with a part of ours** | See the next table | `keep.ts` in Task 7 |
| **Do `[[…]]`, callouts, `^marks`, `%%…%%`, `==…==` stay in a block that was changed?** | **Yes** | They stay plain text in the editor and are only drawn as what they are. All of them typed at the end of 441 paragraphs: none got a backslash. Formulas and hidden parts over several lines, and tables with a row longer than the head, are shown as text, or they would look wrong | Our rules, about 150 lines |
| **Does the cursor stay when others change something?** | **Yes** | 5 places (paragraph, point, point further in, cell, callout) with 8 changes around each, in both browsers: 80 of 80. One step back takes back only what was typed here. A line on the screen moved by 1 pixel at most when 12 paragraphs came in above it | As planned |
| **Does a half-typed Japanese word stay whole?** | **Yes** | In Chromium with its own way to put words together, in WebKit with the same events sent by hand. A change above, below or in the same paragraph never broke the word. In the ten minutes, 547 changes came in the middle of a word | A real keyboard: the owner |
| **Ten minutes of typing, a whole page by an agent every 20 seconds** | **Nothing lost** | 1,052 words in WebKit and 1,184 Japanese ones in Chromium, about 600 times saved, 30 whole pages by the script. Lost 0, twice 0, jumps of the cursor 0, the window and the saved page the same at the end. One of the script's pages wasn't taken, because it had changed the same piece. What the script wrote in its own form (points with three blanks, tables without any) was there at the end byte for byte. **The run before this one failed: 41 words came twice.** See point 1 | The rules of Task 8 are new, see below |
| **VoiceOver** | **Open** | What a program can see is right: headings with their level, lists, tables with heads and cells, the marked line of the slash menu, "agent-a changed 3 places" as a message. axe finds nothing. Missing: a box to tick has no state | Boxes in Task 7. The owner listens |
| **Keyboard alone** | **Yes** | Tab goes in and out, and inside a table to the next cell. Every kind of block from the slash menu. ⌥⇧↑ and ⌥⇧↓ move a block, a point or a row. The table's menu does all of its lines | As planned |
| **1 MB and 20,000 pieces** | **No** | See the table of times | 250 KB and 5,000 pieces. Above that as plain text, with the button "Open in the page editor" and "It can get slow." |
| **Choosing over several blocks** | **Yes, with one gap** | With the mouse and with Shift and the arrows, copied as Markdown, typed over, taken back. **The gap:** if Shift and ↓ would step into a table, the choice falls back to the first paragraph. A plain field of the browser goes on. The cause is known: the package for tables takes it for a mistake | Task 7 mends it |
| **Dictation, spelling help** | **Looks right** | A corrected word and a whole sentence without a key went in where they belong, and one step back takes them out | The owner tries the real ones |
| **Diagrams in a frame without our key** | **Yes** | Six kinds, in both browsers, 5 to 44 ms each, shown as pictures. The frame couldn't reach the page, and its policy allows one script and nothing else. A script in a diagram is only words. Nothing was asked of the internet. A broken one says in which line | One plain script of 2.6 MB, loaded only when needed |
| **A menu for tables** | **Little work** | 62 lines with our own menu and Milkdown's commands: rows and columns in, out and moved, sides, the whole table out | `crepe` and Vue aren't needed |

**One word changed, in each block of all 60 notes:**

| Who writes the text | Only the word changed | Its piece got another form | Other pieces changed too |
|---|---|---|---|
| Milkdown alone | 287 | 130 | 321 |
| With our rules | 382 | 96 | 232 |
| The same, and then the core's `keep_spelling` | 489 | 123 | 98 |
| **With our rules and `keep.ts`** | **705** | **5** | **0** |

(738 tries in the first row and 710 in the others: our rules show some blocks as plain text, and those have no words to pick.)

With every single word of 59 notes it was 1,924 of 1,937. The other 13 stayed in their piece: a link that showed its own address and now has another name, the line under a heading, a backslash that wasn't needed any more.

`keep.ts` writes the changed block twice, as it was and as it is, puts only the difference into the old text, and reads the place once more to see that it says the same.

**Other changes,** 3,034 of them: points, rows, boxes, blocks moved and taken out. No letter was lost. In 8 the page reads differently when it is opened again, mostly because a footnote or a piece of HTML was taken apart. In 34 a piece more than needed got another form: in 15 of them two lists became one, as the paragraph between them was gone, and in 10 it was the title of the same callout. In 40 `keep.ts` found no way and took Milkdown's own text. That never happened on the long page, and changes the form of the lists around at the worst.

**Changes by chance,** one to six at once: 7,484 pages. No word was lost. 151 read back with the same letters in another form, and 4 differ in a sign of Markdown (a dash, a star, a bar), all where somebody had cut a hidden part or a table shown as text in two.

**Words far apart in long pages** (711 blocks): 450 pages with two to five words changed. In 389 nothing else changed. In the others it was the piece itself, or at most 19 lines of one list with numbers.

**Others change something right beside the cursor,** by chance: 11,400 pages. No word twice, none gone, and the block with the cursor stayed as it was. With Milkdown's own comparing, 552 of 2,280 had a word twice.

**Times,** best of 3 for opening, the middle of 40 for keys. The load of the Mac stands beside them (it has 18 cores).

| Page, pieces | Opens | A key | Our text after a change | Milkdown's own text | Somebody else's change is shown | Load |
|---|---|---|---|---|---|---|
| WebKit, 100 KB, 2,100 | 0.19 to 0.21 s | 9 ms | 4 ms | 0.4 to 0.5 s | 4 to 6 ms | 39 to 102 |
| WebKit, 200 KB, 4,200 | 0.34 to 0.42 s | 15 to 16 ms | 4 ms | 0.8 to 1.0 s | 9 to 10 ms | 24 to 103 |
| **WebKit, 250 KB, 5,300** | **0.47 to 0.52 s** | **18 to 20 ms** | 4 ms | 1.1 to 1.4 s | 8 to 13 ms | 34 to 97 |
| WebKit, 350 KB, 7,400 | 0.64 s | 24 ms | 4 ms | 1.8 s | | 52 |
| WebKit, 500 KB, 10,500 | 1.1 s | 34 ms | 7 ms | 2.8 s | | 71 |
| WebKit, 1 MB, 20,800 | 2.1 to 2.4 s | 66 to 81 ms | 5 to 6 ms | 4.3 to 5.9 s | 41 to 49 ms | 54 to 106 |
| Chromium, 250 KB, 5,300 | 0.42 to 0.48 s | 12 to 14 ms | 3 to 4 ms | 1.2 to 1.4 s | 7 to 8 ms | 61 to 102 |
| Chromium, 1 MB, 20,800 | 2.0 to 2.1 s | 41 to 54 ms | 4 to 6 ms | 4.7 to 7.0 s | 23 to 30 ms | 64 to 106 |

The bar was 500 ms for opening and 32 ms for a key. **250 KB is right on that bar,** not below it: at 200 KB there is some room. At 1 MB nearly all of a key's time is the browser's own, laying out the page. Four ways to style it changed little in WebKit, and one made it four times slower. "Milkdown's own text" was measured once each. The editor with our parts weighs 194 KB packed, without React.

The join itself, by the core: 40 to 63 ms for 1 MB on a less busy Mac, 60 to 63 ms (once 128) on a very busy one, 92 to 194 ms if one side wrote everything anew.

## What the trial found, and what follows

1. **Words came twice.** An agent put a row right above the one that was being typed in. The cell ended in a blank, which Markdown doesn't keep. So it looked changed, and Milkdown's comparing took the new row for it. Tried by chance right beside the cursor, that went wrong in a quarter of the pages. Now the change is worked out against what the editor's text says, and one rule holds over all of it: no word may go from what waits to what is shown, or back. Else all of it waits. It is in Task 8.
2. **Long pages lost their form.** From 500 blocks on, Milkdown's comparing and my own took all between the first and the last change as one. Two words changed far apart gave each block between them another form. Now a common package finds the blocks that stayed. In Task 7.
3. **Two more rules for writing together were wrong.** With "start from the last text that the window had whole", the owner's own words came twice. And an answer that is shown a moment too late took the letters away that were typed meanwhile. Both showed within 40 seconds. A second reading then found more places where the plan's words could lose something. See "The rules for two at once" below.
4. **`keep_spelling` in the core takes one kind of change back without a word:** a cell beyond the last column of the table's head that was changed, added or taken out. comrak leaves such a cell out. It is being mended by itself, on the branch `table-cells`, and Task 4 keeps a test for it. **Not in main as this is written.** Nothing in the app uses `keep_spelling` yet.
5. **A page that begins with `---` as a mere line** lost all its lists and quotes in the editor. They became plain words. That is a known, open fault in the package that reads properties. Our rules go around it.
6. **Code in a sentence that goes over two lines** was cut in two by the first key. Mended with a rule of ours.
7. **Milkdown 7.28.1 instead of 7.27.0.** Its list of changes says that a fault with line ends was mended in 7.28.0. Our notes come back the same with both, so they don't show that fault.
8. **Showing somebody else's change** read the whole page anew: 0.3 s at 250 KB, 1.6 s at 1 MB. Now only what changed is read (the table has those times). In 47,200 random changes it could read just a part 8,590 times, and that was always the same as reading all of it.
9. **Pasted web text** made the page's policy complain because of its colors. They are taken out before it is read. Scripts, frames and `javascript:` links never ran.

## The rules for two at once

The plan's words about writing at the same time left holes, and in one place said two things at once. So this was tried on the same day, in a model: the real state of the editor, our own parts, and the core's own join. Nothing in it goes by a clock. Which thing happens next is written down, or picked by chance. It has no window, so it can't show what the field's focus or a half-typed word does.

**Written down, step by step:**

| What happens | The trial's rules | The plan's words before | The rules now |
|---|---|---|---|
| Something waits at the cursor. The owner types there and leaves | right | right if the window looks first whether something was typed there, as the plan says. **Words gone** if it doesn't | right |
| What waited shows as the cursor leaves. Others write that piece again, the owner types elsewhere | right | **a question without need:** their older words count as the owner's | right |
| The owner types and goes on to the next paragraph. News comes before the second is over | right | **words gone,** if news is shown when it comes. The plan didn't say | right |
| A paragraph is pasted, or a word dictated, while a write is under way | right | **never sent** | right |
| A box is ticked while a write is under way | right | **never sent** | right |
| Enter while a write is under way, and others write beside it | right | right | right |
| A write is refused, and the owner types elsewhere | right | **words gone,** also from the window | right |
| A new paragraph is written, the answer gets lost, and more is typed | **there twice** | **there twice** | right |

So the trial's own rules had only the last of these faults. Its ten minutes had no refusal and no lost answer. What it did right wasn't in the plan's words.

By chance, the plan's words before went wrong in 142 of 210 rounds, and the trial's rules in none.

**The rules as they are now.** The model has more in it: events with numbers, so that a window knows its own echo; answers that are lost before or after the write was done, repeated, or "done already"; a refusal by the core, and one from in front of it; `WhichStart`, and mail that waits for a yes, also with an agent's change before the yes; a phone whose copy is older than its answer, or whose answer comes without its text; news that came while a page was opening; `⌘Z`; others who take a piece out; two windows of the owner's, or a window and the phone; closing at the last with a write under way, several windows at once, and an opening that is cut off in the middle; a hard stop; and a page open as plain text.

| | Rounds of 36 steps | Went wrong |
|---|---|---|
| In the editor, 12 seeds | 4,800 | No word lost and none twice, but for 2 in which the join kept a heading twice, see below |
| As plain text, 12 seeds | 90,000 | No word lost and none twice. In 5 a tick was lost, and in 7 the owner was asked once without need. Both are the join's |

The last three rules (the phone's copy, the start after a yes, news while a page opens) were in half of the seeds: 2,400 and 30,000 rounds.

**Each rule switched off.** All 19 go wrong in a course that is written down. By chance, in 1,500 rounds as plain text:

| Instead of the rule | What goes wrong | By chance |
|---|---|---|
| Each news asks, also the window's own echo | A write for nothing after each write | 1,029 |
| A repeated answer counts as new | Theirs isn't seen | 3 |
| Leaving the paragraph causes nothing | Theirs isn't seen | 231 |
| An answer is always shown | Words gone | 948 |
| The next write starts from the whole answer | Theirs is gone | 192 |
| It starts from the old text after an answer that wasn't shown | Words twice | 22 |
| It starts from what was refused | Words gone | 122 |
| A new write if no answer came | Words twice | 2 |
| What was typed after a write has that one as its start at once | Words gone after a refusal | 8 |
| `WhichStart` is answered under the old number | Refused | 39 |
| One draft for all windows, put together | Words gone or twice, the whole page twice | 61 |
| A window goes on sending after it was asked at the last | Words twice | 188 |
| The window goes only by the page's own number as it opens | Theirs isn't seen | 70 |
| The phone shows any copy | An older page is shown than the one that was answered | 4 |
| After a yes the next write starts from the joined page | Theirs is gone | 1 |
| "Done already" counts as a refusal | Words twice | only in its course |
| A refusal at the door counts after a lost answer | Words twice | only in its course |
| A newer write doesn't take the place of the one that waits for a yes | Words twice | only in its course |
| Only the line waits in plain text, not the piece | A paragraph is half theirs and half the owner's | only in its course |

So chance alone finds the rare ones too seldom: the plan's tests have the written courses, too.

**What it found in the trial's own parts, and what is mended** (tried in a copy, and in the plan):
- **Each blank at the end of a paragraph made the whole page come out in Milkdown's form,** lists, tables and headings, for as long as it stood there: `keep.ts` read its own text once more, the blank wasn't in it, and it took Milkdown's text. The trial had typed only words that end in a letter, so it never saw that. Now blanks at the ends of a block count nowhere. All 60 notes and the 710 changed words come out as before (705, 5, 0).
- **After two windows had written in one line, a blank was left** in one of them, in 46 of 2,400 rounds. Nothing was lost, but the next word typed there brought a question for nothing. Now such a block comes in whole, and it is 0.

If the same box is ticked in two windows and one takes that back with `⌘Z`, the tick is gone in both. That is meant so.

**What it found in the join,** in main and on the branch `table-cells` alike. Both have to do with which old piece is taken for which new one when a stretch changed a lot:
- **A tick can be lost without a question.** From `- [ ] first box`, `- [ ] box four`, `- point five`, the owner ticks box four. Others tick the first box, write "seen" behind box four, add a point at the top and take the last one out. Box four isn't ticked any more.
- **A changed heading or box can be there twice,** in both versions, with a question. That happens if one side changed it and the other did, too, and added something right beside it.

Both are being mended on the branch `join-ticks`, and the plan's Task 4 waits for that. The question without need is a third, smaller thing: one side changes a paragraph, the other takes it out and rewords the next one, and the owner is asked about both. Nothing is lost by it.

**Settled by trying:** if others make another *kind* of block of the one with the cursor, such as a paragraph out of a list, and the owner then writes in it, the words are right, but that one list or table gets Milkdown's spelling. `diffArrays` of `diff` 10.0.1 keeps to `maxEditLength` and gives nothing back above it. And how long a page can be to go from the phone together with the text that it began from is measured with real escapes: Task 21 has the numbers.

**Not tried:** the one second and the five, as the model has no clock; the pieces of long mail; the core's side, which isn't built; a full disk, a backup put back and an old key, which are only in the plan; and all of this in a browser, but for what the ten minutes did.

## The join (Steps 2 and 3)

Built and measured in Task 3. The numbers are from its report and its pull request (100), but for the last two lines.

| | Needed | Came out |
|---|---|---|
| Pieces lost or doubled | 0 | 0 in 200,000 pages of each kind. In raw wild edits, 25,000 of each sort, rare cases remain, and that pull request lists them |
| Its own check has to step in | at most 1 in 1,000 | A test holds it to that. No page was given up in the last 200,000 of each kind |
| Asks although different pieces were changed | 0 | **77 in 200,000.** One question too many, nothing lost |
| The 60 notes through the core | | All cut and put together again. 631 of 633 pairs of changes joined right, and two asked, both with a reason |
| 40 everyday pairs: a small change by the owner, a whole page by an agent | at least 36 read well, the rest with the place shown | 35 read well, 4 show the place, **1 reads badly:** the agent moved a section up, and the paragraph that the owner had written below its table stayed behind, without a word. This is with `keep_spelling` first. Without it a table that was only lined up anew asks too |

**To the letter, two numbers aren't reached:** 77 needless questions instead of 0, and 35 good pairs instead of 36. The plan says to take turns if the three numbers of Step 2 can't be reached. I kept the join: one needless question in 2,600 pages loses nothing, and with taking turns every page would ask. Of the 40 pairs it allows 4 bad ones, and there is one. Say so if you want it otherwise.

An agent wrote and read those 40, and read 43 harder ones from the review: 27 of them join without a question, 16 show the place, and none is wrong without a word. **No person has read any of them.**

## For the owner, ten minutes

In Safari, which has the same engine as the app's window. The page is the trial's, so it isn't in the repository: whoever does this with you starts it and gives you the address.

1. **VoiceOver** (⌘F5). Press Control, Option and → through the page. Do you hear "heading level 1", the lists with how many points, the table with row and column? Are a heading and the paragraph below it kept apart?
2. Click behind "The last paragraph.", press Enter, type `/`, then ↓ a few times. Is each line of the menu said? Press Esc.
3. Press "Let agent-a write in five seconds" at the bottom. After five seconds: do you hear "agent-a changed … places"? Turn VoiceOver off with ⌘F5.
4. **Dictation.** Click into a paragraph, start it as you usually do, say two sentences. Then ⌘Z.
5. **Spelling.** Type `teh lihgt` and a blank. Is it underlined? Press it with the right button and take a correction.
6. **Japanese,** if you have that keyboard: press the button from 3, click into the last paragraph and begin a word at once, so that the change comes in the middle of it. Is the word still whole?

If one of these is wrong, say which. The plan has a way for each: "Show as text" at the worst.

## What stays open

- Small ones: a picture from elsewhere is an `<img>` that our policy refuses, and has to be a link (Task 7 has it). A table inside of a quote that has only a head gets an empty row (Task 7 has it, with a test of its own, and so have the box to tick without a state and Shift with the arrows into a table).
- If others change the paragraph with the cursor and something beside it at once, and it isn't sure which is which, both wait until the cursor leaves. That is on purpose.
- Everything above that needs ears, a voice or a keyboard, and the app's own window.
- The 40 pairs, read by a person.
- Long pages could open in parts, the first screen first. Not tried.
- Real pictures, dropping a file, a phone.
- The menus are rough: no look, no words agreed. Task 2 draws them.

## Saving an existing file in a Mac folder, 2026-12-31

In a temporary directory on the Mac, the core test in `tests/files.rs` changed one line
while another writer changed a different line. Both edits survived. The original stayed
on disk with a link while an open file descriptor still referred to it. The replacement
kept its byte order mark, CRLF and mode 0640. Restoring over a later outside edit was
refused until that text was explicitly reviewed. A further change invalidated the review.
Restoring over the expected version and reversing the restore brought back
the exact bytes. Removing the folder and emptying Trash left the file on disk alone.

The server test used a stand-in for the Mac confirmation. A refused grant allowed no
write. When another program put the earlier words back, the owner could read a proposed
draft without changing the file. An agent could not read the saved versions. With
a separate grant the agent could edit an existing shared text. Revoking access or
changing the file after a read stopped the save. The owner saw who wrote it and
restored the earlier text. A stand-in for the Mac’s Trash kept the file under its
own name. An undo did not remove a different file that took the same name.

Still to try on a spare copy with a person at the Mac are Files & Folders prompts,
login without a window, Finder tags, access control lists, creation dates, iCloud
sync between devices and an open editor such as Obsidian. The swap keeps a hidden
file beside each edited file. A test wrote twice through a handle left open over
the swap. Preview found its later text. The first comparison expired after the
second write. Restoring the new text and undoing the restore kept both versions.
No process checks when the last writer has let go. At least an hour after
a confirmed save, a change in the folder or a new start checks the hidden file.
Only a recorded copy with the same name, identity and saved bytes goes away.
There has been no trial of hard stops during the swap or a full disk.
