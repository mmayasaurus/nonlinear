# Stage 7: files and docs. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner and their agents write pages together, at the same moment, and nothing either of them wrote is lost. The owner opens and edits notes, texts, tables and code in the app, and no file of theirs outside of Nonlinear is ever changed without a way back.

**Architecture:** A page is a Markdown text, and nothing else is the truth. Every write says which text it started from. The core cuts the three texts (the start, yours, theirs) into *pieces* (a paragraph, a point of a list, a row of a table) and joins them. Where both changed the same piece, one text stays in the page and the other is kept beside it. The editor only shows Markdown and writes Markdown. A note in a folder of the owner's stays a file in that folder: there is no second copy that could differ. Before a file outside is written, what is in it is kept. The core and the server do all of this. The page can only ask for it.

**Tech Stack:** as in 1b, and: @milkdown/kit 7.28 (ProseMirror and remark; 7.27 before the trial, 2026-12-29), comrak 1.4, similar 3.3, csv 1.4, trash 5.4, mermaid 13; CodeMirror 6 as in stage 11.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.3, 2.1, 2.3, 2.5, 2.8, 2.9 and 2.13 (stage 7). It builds on `2026-12-26-stage-1b-the-window.md`, mainly its Tasks 3 to 6, 8, 9 and 14; its second and third part also on stage 3 (`clones`, `worktrees/git.rs`) and stage 11 (Task 3, the fence; Task 9, saving and `Desk::ask`). The look: `Docs` and `AllDocs` in `docs/mockups/more.py`, `Files` in `docs/mockups/screens.py`, and `docs/mockups/files.py`. Features: the rows marked 7 in `docs/linear-parity.md`.

**In plain words, for the owner:** you get pages, as in Notion. You type `/` and pick what you want: a list, a table, a picture, your open issues. Pages can lie inside pages, each has somebody who looks after it, and a date until which it counts as checked. Your agents read and write the same pages, also while you are typing. If you and an agent change different paragraphs, both changes are in. If you both change the same paragraph, yours stays, and theirs lies beside it until you have looked. You can also add a folder from your Mac, for example your Obsidian notes, and read and write them here. Before Nonlinear changes a file in it, it keeps the file as it was, and one press puts it back.

## The short design
### What you get
- **7a, pages.** Blocks, a slash menu, pages inside pages, links to issues and pages, an owner, "checked until", versions, private drafts, export as Markdown. Agents take part through `non`. Needs only 1b.
- **7b, your folders.** Add a folder, look through it, edit notes, plain texts and tables (`.csv`, `.tsv`). It works both ways: what Obsidian writes shows here, and the other way round. Needs stage 11's fence and saving.
- **7c, files of a repository.** Open one, change it, press "Make a pull request". No file of the repository on your Mac is touched. Needs stage 3.

**Who edits what:**

| What | Its one home | Editor | Saved |
|---|---|---|---|
| A page | the database | page editor, or "Show as text" | by itself |
| A note (`.md`) in a folder you added | the file | the same | by itself, 2 seconds after you stop |
| Another text or code file there | the file | CodeMirror | with `⌘S` |
| A table (`.csv`, `.tsv`) | the file | a grid | with `⌘S` |
| A repository's file, no issue open | GitHub, as a branch | page editor or CodeMirror | kept as a draft, then "Make a pull request" |
| A file in the worktree of an issue | the file | stage 11b. This stage only leads there | with `⌘S` |
| A file on an issue or a project | our store | as for its kind | by itself, as a new version (Task 18) |

### The hard part: two write one page at once
**How agents write decides it.** An agent doesn't type. It reads a page, thinks for a minute, and sends the whole text back. So Nonlinear never sees what it *did*, only what came out.

| Way | What happens with an agent's whole text | For us |
|---|---|---|
| **A CRDT** (a kind of text that joins by itself: Yjs, Loro) | It joins what each *did*, letter by letter. A whole text has to be turned into letters added and taken away first. It never says "you both changed this", because to it there is no such case | Leave. See below |
| **Joining by lines**, as git and `similar` do | Good for code. In prose, a new paragraph next to a changed one already counts as a clash | Leave for pages. Stage 11 uses it for code |
| **Taking turns**, both versions shown each time | Nothing is lost, but you decide after every write of an agent | Leave. It was the way out if Task 1 had failed |
| **Joining by pieces**, and both shown where the same piece was changed | Different pieces go in without a question. The same piece is the only thing that needs you | **Take** |

**Tried on 2026-12-26** with throwaway scripts, in the versions named here:

| Tried | What came out |
|---|---|
| Loro 1.21.3, one sentence. You: "A claim ends after 45 quiet minutes, or when you say so." The agent: "Claims end when an agent has been silent for half an hour." | "Claims end when an agent has been silen45t for half an hour, or when you say so." |
| The same, both change 30 to 45 | "The limit is 4545." |
| The same, a to-do list, both tick the first box | `- [xx] one`, which is no box any more |
| The same, joined by lines | Both sentences one after the other, and nobody is told |
| `similar` 3.3.0, `TextMerge::from_lines`: you add a paragraph, the agent changes the next one | A clash, though both could stay |
| The same: both add a paragraph at the same place | A clash, though both could stay |
| Joining by pieces, a rough version of the rules in Task 3: 30,000 random rounds with short pages and up to 8 changes | It asked in 5,910 rounds, and each time both had touched the same piece. In 1 round a piece was lost, in 5 one was in twice. So the join has to check its own result, and does (Task 3) |

Nothing here is a fault of these programs. A CRDT is right when several people type, offline too, and each key press is known. We have one person who types, and agents that send whole texts. There are three more reasons. It would be a second truth beside the Markdown. Milkdown's way of leaving untouched text alone is meant to stay off with it, or needs the same start in every window (its source, `markdown-source.ts`). And its history grows with each letter. If several people write at the same moment, stage 9g puts such a text beside the page for as long as they are there (its Task 3). The rules below stay for everything that arrives as a whole text. Pages stay Markdown, so nothing has to be thrown away.

**The rules,** the same as for the canvas (stage 8):

| What happens | Result |
|---|---|
| You and an agent change different pieces, or one adds beside what the other changes | Both are in. You see a soft mark: "agent-a changed 3 places. Show. Take back" |
| Both add at the same place | Both stay, yours first |
| Both make the same change | It is in once |
| An agent changes a piece that somebody else changed since it read the page | Nothing of its call goes into the page. It is told those places with both texts, exit 1, and writes again. Its text stays among the versions as "not taken". With `--beside` it puts its words beside yours instead |
| You change a piece that an agent changed since | Yours goes in. Theirs lies beside it: "agent-a wrote this meanwhile. Take it. Keep both. Leave it" |
| An agent's change arrives for the piece where your cursor is | It waits until the cursor leaves. If you changed nothing there, it then shows. If you did, the line above holds |
| An agent sends a text in which something you wrote is missing, or more than a third of the page | It isn't taken, exit 1: "This leaves out 2 paragraphs that the owner wrote: …" With `--take-out` it means it. You are told, and one press puts them back |

The last row matters most. An agent that read your new paragraph and forgets it, or writes "(the rest stays as it is)", makes no clash at all. No way of joining would notice.

**Your own undo.** `⌘Z` takes back your last step and never an agent's. Tried: a change with ProseMirror's mark `addToHistory: false` stays when the one before it is undone.

**What a write started from.** Each text of a page that the core gives out is kept under the hash of what is in it, and the core tracks the last full current version a session read or saved without a merge or conflict. The owner's window sends the text itself along (`start`), because it can have one that nobody else has: a page in which something still waits at the cursor. The phone names the hash, and sends the text only if the Mac asks for it (Task 21). So the core always has all three texts, also after a restart, and also when the phone sends something a week later.

**Versions.** While one person types, the text is saved each second, or every 5 seconds without a pause. It becomes a *version* when somebody else reads or writes the page, after 10 minutes, and when the page is closed. For each version the core knows who wrote which piece. Putting back an old version makes a new one.

**"Checked until"** is said by you, or by the agent that looks after the page, who then has to say how it was checked. A change by somebody else ends it: "Changed since it was checked". When the date is over, the page's owner gets one line.

### A file outside is never changed without a way back
1. **Kept first.** What is in the file, byte for byte, goes into our store and is read back, before anything is written. If that fails (a full disk, a file that can't be read), the file isn't written, and it says so.
2. **Written down first.** The change stands in the database as *begun*, with both hashes, before the file is touched, and as *done* after. Whatever is still *begun* at a start is looked at and named.
3. **Swapped, not overwritten.** Stage 11's Task 9 has the way: a new file is made beside, the two are exchanged in one step, and what came out is looked at. If it isn't what was expected, somebody else wrote in that moment, and theirs is joined in.
4. **Only what you changed changes.** All else stays, byte for byte: line ends, the order and spacing of properties, the way lists are written, rights, colors in the Finder, the date it was made.
5. **Nothing is deleted.** "Delete" moves a file to the Mac's own trash, after a question. A new name never lands on a file that is there.
6. **The way back** is on each file ("Versions") and on each folder ("What Nonlinear changed here"), and in every backup. It ends only when you empty our trash, item by item.

**It writes only text.** A file that isn't plain text is shown and never written, so there is no kind that we could spoil.

### Pages in Markdown
Everything on a page has a form in Markdown that other programs can live with:

| On the page | In the text |
|---|---|
| Headings, lists, boxes to tick, quotes, code, tables, footnotes | GitHub's Markdown |
| A callout | `> [!note] Title`, as in Obsidian and close to GitHub's |
| A link to a page or note; a picture | `[[How claims work]]`; `![[picture.png]]` for a note, `![caption](/file/12)` for a page, and `[brief.pdf](/file/13)` for any other file. The number is that of the file, as for an attachment of an issue. A size stands behind it, where other programs pass over it: `/file/12#width=50`. An export writes `files/…` |
| A link to an issue | its ID. It shows with title and status, as in 1b |
| Issues from the board, live | a code block named `issues` with lines such as `label: claims` |
| A canvas (stage 8), a diagram | a code block named `canvas`, `mermaid` |
| A part that folds | `> [!fold]- Title`, and `+` instead of `-` if it is open at first; the lines below it begin with `>`. That is a callout of Obsidian that folds, so `[!tip]-` folds too. Not `<details>`: its end stands on a line of its own, which two writers at once can tear off, and then the rest of the page is folded away |

What the editor doesn't know stays as it is and is shown as text. HTML is shown as text and never runs (tried: a `<script>` in a page made no script).

### Which editor
Looked at on 2026-12-26: npm registry, the projects' own pages and sources. The weight is measured: all in one file with esbuild, minified and gzipped, without React. Split up, less of it would load at first.

| Editor | License | Weight | Markdown | Keyboard and VoiceOver, by its own pages |
|---|---|---|---|---|
| **BlockNote** 0.59 (named in the design, 2.3) | MPL-2.0. On the list for tools, not for what ships in the window | 1,460 KB | Calls both directions *lossy* itself (`blocknotejs.org/docs`, "Markdown Export", "Markdown Import") | An issue "Keyboard navigation around images / tables / code blocks" is open (2514), and one about a test for all of it (3208) |
| **Milkdown** 7.27, `kit` without its `component` part | MIT | 167 KB, no Vue, adds no `<style>` | Made on it. `preserveSourceCtx`: what wasn't changed keeps its text byte for byte | The field says `role="textbox"` and `aria-multiline` (seen). Its tests pass in WebKit on a Mac (pull request 2737) |
| Milkdown with its ready surface, `crepe`, without its code editor, formulas and AI | MIT | 420 KB, brings Vue | the same | All buttons work by keyboard and have names since 2026-12-16 (2655) |
| Tiptap 3.35 | MIT | not measured | "a early release"; one block in a table cell (`tiptap.dev/docs/editor/markdown`) | "it's up to you to make sure that the editor is accessible" |
| Lexical 0.54 | MIT | not measured | No table among the ones it brings (`lexical.dev`, `@lexical/markdown`) | not looked into further |

**Tried with one note** in Obsidian's style (properties, wikilinks, a callout, tables, lists of three kinds, `<details>`):
- *BlockNote:* opened and saved without a change, the properties became a line and a heading, the callout lost its form, `[[…]]` became `\[\[…\]\]`, and `<details>` became a list.
- *Milkdown:* opened and saved without a change, the note came back byte for byte. After one word was changed, only that block was new. But inside it `[[…]]` became `\[\[…]]` too, which breaks the link in Obsidian. A rule of three lines for its serializer (the part that writes Markdown) cured it. In a list, the block is the whole list, and an indent of four became two.

**Pick: Milkdown's `kit`,** with menus made of the parts that 1b has (React Aria). So the editing isn't ours, and the look is. **Task 1 agrees (2026-12-29, `docs/notes/stage-7-trial.md`):** the menu for tables took 62 lines with our own `Menu`, so `crepe`, which was the second choice, isn't needed. We found no page of Milkdown that promises VoiceOver, so the owner tries it (the steps are in that note). Two things are known: VoiceOver can run a heading and the next paragraph together (Tiptap's page on accessibility, with a cure), and WebKit's bug about lists in editable text is closed (248179).

### Open choices
| Choice | Ways, and what each costs | Pick |
|---|---|---|
| A folder of notes | **Two copies kept alike:** works while the folder is away, but one more thing that can differ. **The file is the page:** nothing to keep alike; when the disk is away, the note is shown as last seen and can't be written | The file is the page |
| Where owner and "checked until" of a note are kept | In the note's properties: Obsidian sees them, and each check writes into your file. **In the database:** your file stays yours | The database |
| A repository's file | **A worktree** as for an agent: it runs the repository's own hooks, and has to be cleaned up. **GitHub's own call for a commit:** nothing local, a second way to write there. **git without a folder** (`hash-object`, `commit-tree`, `push`): no file changes, no hook runs | git without a folder |
| Finding the pieces | The editor's parser in the window: then the rule would live in the page. **comrak** (BSD-2-Clause) in the core: tells line and column of each block (seen) | comrak |
| Tables: the grid | A spreadsheet package: heavy, with a look of its own. **React Aria's table,** as in stage 4 | React Aria |
| Films from Loom or YouTube, Figma | **A frame** on the page: loads outside code beside the window's key, and tells them what you read. **A card** with name and link | A card. See decision 6 |

### What it won't do
- It is no spreadsheet: a grid holds texts and never works anything out. Excel, Word and PDF are looked at, not edited.
- It doesn't show two cursors. You see who is reading or writing, and what they changed. Several people at the same moment, with their cursors, come with stage 9g (its Tasks 3 and 5).
- It doesn't run Obsidian's add-ons, and shows their blocks as text. At first the folder `.obsidian` and everything with a dot in front isn't shown and isn't written ("Hidden files" at the folder).
- It doesn't rename links in your other notes when you rename a note. It says how many point there.
- It can't keep an agent that runs outside a sandbox away from your folder. The switch for agents says what *Nonlinear* gives them.
- On the phone: pages can be read and written, a repository's files only read. That is what is built here, and no rule about phones: what a phone may do is set at each phone (stage 2).

### What can be set

The first choice is in bold. Rights are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Hidden files of a folder | **Hide** / Show | "Some of them steer other programs." | At the folder, folded. Task 14 |
| Pictures from the internet | **Only when I press** / Show them | "Whoever put it there sees when you look, and from where." | Settings > General > Writing. Task 12. The server fetches them, so the page stays shut |
| Films | **A card** / Play them here | The same, and "Its code runs in a window beside your work." | The same place, folded. Playing waits for stage 11b's view for the running app, which is shut off from everything else |
| "Share…", the part "Your agents" | On a page, "Only some…" opens the shared “For” picker (6d/54a). Otherwise: Can't see it / Can read / Can suggest (with Task 22b of [9i](2026-12-29-stage-9i-what-other-apps-do-well.md)) / Can write. At first **Can write** for a page, a canvas and a project, and **Can't see it** for a folder that you add and for a chat | "What agents read goes to their company." | The window "Share…" at the thing, and in words at its name, in sight. Tasks 5 and 9b; a folder: 14 |
| May they see files in it that may hold passwords? (added on 2026-12-29) | **No** / Yes | "What is in there goes to their company, too." | At the folder, in sight as soon as agents see the folder. Task 14 |

**"Add it anyway"** stands at a folder that Nonlinear advises against, and is saved nowhere: "Nonlinear then sees all that is in there, and it can be slow." A table or a folder that is bigger than the numbers below opens whole after one press, "This can get slow". A page that is bigger opens as plain text, and in the page editor after one press.

## What only the owner can decide
1. **The drawings** of what isn't drawn yet (Task 2). Each is built only after your yes.
2. **Another editor than the design names.** The design says BlockNote. I tried both with one note, and BlockNote changed it just by opening and saving. *I recommend Milkdown.* The menus around it are then ours, made of parts we have. *If you say nothing: Milkdown. Task 1 agrees.*
3. **May agents change a page of yours at once,** or does each change wait for your yes? *I recommend at once, with "Take back", and one choice for each page, in the window "Share…".* *If you say nothing: that.*
4. **May agents see the folders you add?** Your notes can be private. *I recommend: no, until you turn it on for that folder, first reading, then writing.* *If you say nothing: no.*
5. **May Nonlinear write in a folder you add?** Then it keeps the text of your notes as it last saw them, and the files as they were, also in your backups, so also in the second folder off your Mac. *I recommend yes for your notes; that is what makes the way back.* *If you say nothing: a folder is only looked at, and nothing of it is kept.*
6. **Films and drawings from elsewhere** (Loom, YouTube, Figma): *I recommend a card that opens your browser.* Playing them here would let their code run in the app and tell them what you look at. *If you say nothing: the card.* Since 2026-12-27 it is a setting, see above.
7. **A button that makes a pull request in your name.** *I recommend yes, with a question by the Mac each time that names the repository, the file, and whether everybody can see it.* *If you say nothing: the button makes an issue with your changed text, and an agent does the rest.*

Nothing in this stage costs anything or starts an agent. 7a and 7b open no way to the internet. 7c uses the GitHub sign-in that is on this Mac.

## Global Constraints
Those of 1b, 8 and 11, and:
- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists.
- **One button "Share…" for agents and for people.** It opens one small window with two parts: "Your agents" (this stage) and "Other people" (9f). Until sharing with people is there and turned on, the second part is one quiet line that leads to where it is turned on. The same window stands at a page, a file, a folder, a canvas, a project and a chat, with the choices that fit each. Nothing else says what agents may do with a thing: no switch beside it, and no second name for it.
- **No function writes, moves or removes a file outside our own folder except `outside::put`, `outside::rename` and `outside::to_trash`.** A test reads the source of `crates/` for every other call of its kind and knows each by name.
- **A path outside goes through stage 11's fence.** `Fenced` is the only thing that `outside` takes. Files that usually hold passwords, and files that start programs by themselves, are treated as there.
- **A file that may hold passwords is the owner's own file (changed on 2026-12-29).** Before, it was a name and nothing else. Now:
  - *Reading:* Nonlinear hides it only at first. Its name stands there, and "Show it anyway" opens it to be read, until it is closed. Nothing of it goes into the search, into the history or to an agent.
  - *Changing:* "Change it" says first: "Nonlinear keeps the old version in the history, and so in your backups. What is in it stays there." The answers are "Keep the old version", "Keep none" and "Back", and none is filled. "Keep none" says: "Then nobody can put it back." With it no version, no draft and no backup of ours has anything of that file.
  - *Agents:* Files that may hold passwords stay private even when you share the folder.
  - *In a pull request* the owner is asked, and an agent is refused (Task 19).
- **Folders that can’t be added** include a whole disk, the home folder itself, system and hidden folders, Nonlinear’s own data, and folders that overlap another folder in Docs. Check the destination of a link the Mac picked. Skip links inside the folder.
- **The text is the truth.** No block has a number, a color or a state that isn't in the Markdown.
- **Text on a page is somebody's words.** Agents get it quoted, with who wrote it. What came from outside is marked.
- **A folder gets more rights only by a yes in a window of the Mac** (`Desk::yes`), not by the page alone: a script on our page could otherwise open private notes to agents.
- **The window joins nothing.** It sends its text and where it started, and shows what comes back. (Only while several people are in a page at the same moment does the live text of 9g, Task 3, join in the window.)
- **Up to here it is quick, as far as the trial shows:** a page or note of 250 KB and 5,000 pieces in the editor (2026-12-29. It was 1 MB and 20,000 pieces: that takes 2 seconds to open and 40 to 80 ms for a key. The core still joins texts of 1 MB), a table of 20,000 rows to edit, a folder of 50,000 files. **A page or note above that opens as plain text, all of it,** with the button "Open in the page editor" and the words "It can get slow." **A table or a folder above that is shown in part,** says so, and has "Open all of it. This can get slow". The number for pages is measured (Task 1). Those for tables and folders aren't yet: Tasks 15 to 17 do that.
- **Oldest git:** 2.36, as in stages 3 and 11, called only through `worktrees/git.rs`.
- **Tables change only by new numbered files,** called `NNNN_….sql` below. The number is given when the pull request is merged.
- New pinned versions, read 2026-12-26: @milkdown/kit `7.28.1` (2026-12-29: 7.27.0 is from before the mend named below), mermaid `13.0.0`, @codemirror/lang-markdown `6.5.3`, trash `5.4.2` (MIT), csv `1.4.0` (MIT by choice), comrak `1.4.0` (BSD-2-Clause), similar `3.3.0` (Apache-2.0). The other CodeMirror packages as in stage 11. `kit` brings 201 packages with it (Vue among them, for the part that we leave out). 100 of them are new to `web/`, and mermaid's 38. Our own check of licenses lets all of them through as it is, and none of Vue gets into the page (tried 2026-12-29).
- **Milkdown is pinned exactly,** and moves only if the set of notes from Task 1 still passes. Its way of keeping text is new (2026-12-01), and a fault in it (2770, line ends) was mended after 7.27.0, with 7.28.0.

## Review Focus
1. **You type without a pause for ten minutes while an agent sends the whole page every 20 seconds.** Each piece that only one of you wrote is in the page, each that both wrote is in the page or beside it, and the cursor never jumps. Pinned in Tasks 1, 3 and 8.
2. **An agent's text without your paragraph.** Pinned in Tasks 4 and 6.
3. **A note that Obsidian, iCloud and Nonlinear write in the same second,** and a Mac that stops in the middle. The file is whole, and every text is kept. Pinned in Tasks 14 and 15.
4. **One word changed in a note of 3,000 lines with everything Obsidian knows.** Only that piece differs. Pinned in Tasks 3, 7 and 15.
5. **A page that agents can't see, and a folder closed to them:** not in a list, a search, a brief, a link's title, a log or an error. Pinned in Tasks 5, 6 and 14.
6. **A note or a repository that tries something:** HTML, a script, a link out of the folder, a hook, a filter for a file. Nothing runs. Pinned in Tasks 7, 13, 19 and 23.

## File Structure
```
crates/core/src/pages/    pieces.rs join.rs spelling.rs (pure)  write.rs versions.rs tree.rs links.rs checked.rs export.rs
crates/core/src/          folders.rs outside_log.rs table.rs (pure)
crates/core/src/migrations/  NNNN_pages.sql NNNN_folders.sql
crates/wire/src/          pages.rs folders.rs
crates/server/src/        outside.rs   the only file that writes outside our folder
crates/server/src/folders/  look.rs follow.rs;   crates/server/src/repo_file.rs
crates/non/src/           pages.rs; mcp.rs grows
web/src/parts/page/       milkdown.ts (the only file that opens it) markdown.ts (our rules for it) keep.ts (what changed goes into the old text, 2026-12-29) Slash.tsx Bar.tsx TableMenu.tsx blocks/
web/src/parts/text/       editor.ts of stage 11, moved here if it is there
web/src/screens/docs/     Home.tsx Tree.tsx Page.tsx Side.tsx Beside.tsx Versions.tsx
web/src/store/            pages.ts (`follow`: what goes out and what is shown, Task 8)
web/src/screens/folders/  Folder.tsx File.tsx Grid.tsx ToGitHub.tsx
web/tests/notes/          the set of notes: 60 files, written for this, none of anybody's
docs/notes/               stage-7-trial.md stage-7-results.md
```

## What can run side by side
```
7a  1 trial ─ 3 pieces, join ─ 4 writing ─ 5 tree, checked, links ─┬─ 6 non, MCP ─────────────────┐
    2 drawings ─────────┐                                          ├─ 10 export                    ├─ 13 attack, prove 7a
                        └─ 7 editor (after 1) ─┬─ 8 two at once ───┼─ 9 Docs, tree, 9b Share… ─────┤
                                               └─ 11 in issues ────┴─ 12 live blocks, diagrams ────┘
7b  14 the way back ─ 15 notes both ways ─ 16 folders in the window ─ 17 tables ─ 18 files on an issue ──┐
7c  19 a repository's file ─ 20 in the window ───────────────────────────────────────────────────────────┴─ 23 attack, prove 7b and 7c
    21 the phone (after stage 2 and Task 8)      22 notes on a page (after stage 8, Task 3, and stage 11, Task 3)
```
One *core builder* (3, 4, 5, 10, 14, 15, 19), one *editor builder* (7, 8, 11, 12), one *screen builder* (9, 16, 17, 18, 20), one for `non` (6). Never more than four at once, together with the other stages.

**What each part waits for.** 7a: 1b's Tasks 3 to 6, 8, 9, 14 and 20. 7b: stage 11's Tasks 3 (fence) and 9 (saving, `Desk::ask`); if they aren't merged by then, they are built first, exactly as that plan says and as pull requests of their own. 7c: stage 3's Tasks 5 and 6, and `Desk::ask` from stage 11's Task 9. Tasks 1, 2 and 3 wait for nothing but a free builder.

| Shared place | Who else | How |
|---|---|---|
| `migrations/`, `wire/src/{call,edit}.rs`, `trash.rs`, `search.rs`, `brief_parts.rs` | all | One open pull request with a table change at a time |
| `code/{fence,save}.rs`, `web/src/parts/text/` | 11 | 7b takes the swap out of `save.rs` as a function of its own, first and alone |
| `worktrees/git.rs`, `clones.rs` | 3, 11 | New commands only; stage 3's test reads the whole list |
| `notes.rs`, `web/src/parts/notes/` | 8, 11 | Only Task 22 |
| `screens/issue/`, 1b's `Markdown` part | 1b, 3, 11, 12 | Task 11 goes in alone |
| `phone.rs`, `phone_copy.rs`, `web/src/phone/` | 2, 4, 11 | Only Task 21 |

# 7a: pages

### Task 1: The trial that settles the hard part
**Files:** Create: `docs/notes/stage-7-trial.md`, `web/tests/notes/` (60 notes). Trial code doesn't go into the repository. No AI program is started: the agent is a script that sends texts written beforehand.
**Done on 2026-12-29,** all but what needs a person (the two open boxes): `docs/notes/stage-7-trial.md`. Two numbers aren't reached to the letter: 77 needless questions in 200,000 pages, not 0 (Step 2), and 35 good pairs of 40, not 36 (Step 3). The join stays all the same, and that note says why.
- [x] **Step 1: Write the set of notes.** (2026-12-29: written. They come into the repository with the first piece of the editor that tests against them, Task 7, because a change with files outside `docs/` runs every test.) Each thing that GitHub's Markdown and Obsidian's page "Obsidian Flavored Markdown" name, alone and mixed; Windows line ends; no last line end; Japanese, Arabic, a family emoji; one of 3,000 lines.
- [x] **Step 2: Write a rough join by pieces** (rules in Task 3) and let 10,000 random rounds run: a page, two changed texts, among them rewrites of everything, moved pieces and forgotten ones. Count: pieces lost or doubled (has to be 0), rounds in which the join's own check had to step in (at most 1 in 1,000), rounds that need the owner although they touched different pieces (0). A first try on 2026-12-26 is in the design above.
- [ ] **Step 3 (2026-12-29: joined and read by an agent, one of 40 reads badly. A person still has to read them): The same with 40 pairs written by hand** as an agent would write them: a tidied page, a shorter one, one with new numbers. A person reads what comes out. Good: at least 36 read as if one person had written them, and in the other 4 the place is shown.
- [x] **Step 4: Milkdown in a throwaway Tauri app** (2026-12-29: in a page of its own, in WebKit and Chromium, because no window was to open on the owner's Mac that night), with 1b's page policy. Type for ten minutes while the script writes every 20 seconds, once with Japanese input. Then answer:

| Question | If it doesn't work |
|---|---|
| Does the cursor stay, also in a table and a list, when pieces above it change? Does a half-typed Japanese word stay whole? | What others write waits until the page has been quiet for 2 seconds |
| Do our rules for Milkdown keep `[[…]]`, callouts, `^marks`, `%%…%%`, `==…==` in a block that was changed, for all 60 notes? | That kind of block is edited as text |
| VoiceOver in the Mac's web view: headings, lists, tables, the slash menu, "agent-a changed this" | The cure on Tiptap's page; else `crepe`; else "Show as text", and the owner is told |
| Keyboard alone: into the page, out of it, every block, moving a block, a table's rows | A menu for each |
| 1 MB and 20,000 pieces: open under 500 ms, a key press under 32 ms, a join under 50 ms? (Task 3 measured the join: 40 to 63 ms in a release build on a busy Mac, 92 to 194 ms if one side wrote everything anew.) | A lower limit |
| Selecting text over several blocks, dictation, the Mac's spelling help | Named in the notes, and the owner decides |
| Mermaid in a frame without our key, drawn as a picture | Diagrams stay text |
| How much work is a menu for tables with `kit`? Half a day of building tells | `crepe` with our colors, and Vue |

- [ ] **Step 4b (owner): what needs ears, a voice and a keyboard.** VoiceOver, dictation, the Mac's spelling help and a real Japanese keyboard, in ten minutes: the steps are in `docs/notes/stage-7-trial.md`. What is wrong there gets the way out of the table above, before Task 7 is called done. Once more in the app's own window, in Task 7's Step 3.
- [x] **Step 5: Decide, and write down why.** (Joining by pieces, and Milkdown.) **Commit.** `git commit -m "docs: record what the trial for pages showed"`

### Task 2: Correct this plan, and draw what isn't drawn yet
**Files:** Modify: this plan, `docs/mockups/*.py`, `docs/mockups/project/`
- [ ] **Step 1: Read this plan against the code as it is by then, and correct it.** Names that 1b, 3, 8 and 11 chose win.
- [ ] **Step 2: Draw,** in Fleece light and dark, at 1440 × 900 and 960 × 640. *7a:* a page that you write; the slash menu; the bar over chosen text; a table's menu; an agent reading, and one that has just changed 3 places; a piece with another text beside it; "this left out 2 paragraphs"; versions, two side by side; "Checked", "Needs a fresh look", "Changed since it was checked"; "Share…" opened, with its two parts, and a page that agents can't see; Docs with nothing in it. *7b:* adding a folder and its two questions; looking through it; a note; a file as text; a grid; "changed outside"; what Nonlinear changed here; the disk is away. *7c:* a repository's file as a draft; "Make a pull request"; it is open.
- [ ] **Step 3 (owner):** Say yes or no to each, in three groups. Decide the seven points above.
- [ ] **Step 4: Commit.** `git commit -m "docs: draw pages, folders and files"`

### Task 3: Core: pieces, and the join
**Files:** Create: `crates/core/src/pages/{mod,pieces,words,compare,join,draft,numbers,aside,check,spelling}.rs`. Test: `pages/{pieces,join,check,spelling,random,sections}_tests.rs`, `pages/samples.rs`
**Interfaces — Produces,** all pure:
```rust
pub enum PieceKind { Property, Heading(u8), Text, Item { depth: u8, tick: Option<bool> }, Row, Code, Html, Rule, Gap }
pub struct Piece { pub from: usize, pub to: usize, pub kind: PieceKind }       // bytes; together they are the whole text, without a hole
pub fn pieces(text: &str) -> Vec<Piece>;
pub struct Joined { pub text: String, pub places: Vec<Place>, pub second: Vec<u32> }   // `second`: which pieces of `text` came from the second
pub struct Place { pub piece: Option<u32>, pub was: Option<String>, pub first: Option<String>, pub second: Option<String> }   // None: taken out
pub fn join(base: &str, first: &str, second: &str) -> Joined;                  // at a place, `text` has the first one's words
pub fn keep_spelling(old: &str, new: &str) -> String;
```

**Pieces.** A paragraph, a heading, a code block, one point of a list with its paragraphs and code but without the points under it, one row of a table (the first one has the line of dashes with it), one property, each block inside a quote or callout. Blank lines are pieces of their own (`Gap`) and never clash.

**Joining.** Each side is compared with the base, piece by piece (`similar`, over the pieces as wholes). A piece that went and one that came at the same spot are *one changed piece* if they are at least half alike, or if as many went as came: then they are paired by their order. (Without the second half, a sentence written anew counted as a new one, and both stood in the page.) A piece with the same words is the same piece, also if it became another kind: a point that was made a paragraph, a row that now stands among words. If each of the two has a far better match, they changed places and are no pair. New pieces that came where others went stay tied to those: if the other side changed them, they belong to the place, not into the page. Then, for each piece of the base: only one side touched it, theirs counts; both did the same to the same piece, once (two *different* pieces that each side set to the same words, such as "done", stay two); both differently, or one took it out and the other changed it, a *place*. New pieces hang on the piece before them, so a new one beside a changed one is no clash; of two at one spot both stay, the first one's in front, unless the second one's belongs closer to what stands before it: a new row stays with its table, a point with its list, words with the heading above them, properties at the top. If the other side took away the heading above new words and the piece before them, they are a place. The same new piece from both is in once if both put it at the same spot, or, from 60 bytes on, anywhere; the same short row or answer at two spots stays two. A paragraph cut in two, or two made one, is one change. For a box to tick, the tick and the words are joined apart. A piece that one side moved goes with its new spot and the other side's words; if both moved it, the first one's spot counts. If one moved a piece and the other took it out, it is out, without a question: moving isn't changing. Words of one or two ("no", "to do") are no proof that a piece is the same one: if one side moved them and the other wrote them anew, or one ticked such a box and it stands ticked somewhere else in the other, or another box stands where it was, it is a place. If one side only sorted a list of short lines (at least two boxes or three other lines stand elsewhere, and each is there once), each line is itself, so ticks and new words of the other side find it. **Numbers of a list** aren't compared, because Markdown counts by itself. Only the first one says something: where the list begins. If one side changed it, it goes in, and if both did, differently, it is a place at the first point that both have. If one side put a paragraph into the middle, there are two lists, and what the other says about the beginning counts for the upper one. **At the end the function checks itself:** it gets the three texts and the result, and knows nothing of how the joining was done. It looks for a piece that is gone without a place (counted: three equal rows are three), old words beside the new ones of the same piece, something taken out that is back, and an order that neither side had. If it finds one, first only the change next to the fault is left out and named as a place, up to 24 times. If that doesn't help, only the stretch with the fault isn't joined: between two pieces that stand unchanged in all three texts, and then between two headings, the first one's words stay and the second one's are one place, together with the stretches that something was moved to from there. The rest is joined. Only if that is wrong too, nothing is joined, and the whole second text is one place. This isn't for show: the rough version would have needed it in up to 6 of 30,000 rounds.

**`keep_spelling`.** The editor may write a list or a table in its own way. Each piece that means the same as before (comrak makes the same XML of it; its HTML leaves out properties, targets of links and unused footnotes, so a change there would be taken back unseen) gets its old bytes back, as long as the whole still means what `new` means. A text with quotes more than 100 levels deep comes back as it is.
- [x] **Step 1: Write the failing tests:** (the whole task is in main since pull request 100)
```rust
the_pieces_are_the_whole_text()                      // 55 samples written for this, and random texts: byte for byte (the 60 notes: Task 4)
different_pieces_both_go_in()                        // table of 40: first, second, what comes out, which places
a_new_paragraph_beside_a_changed_one_is_no_clash()   two_new_ones_at_one_spot_both_stay()   the_same_change_is_in_once()
the_same_sentence_is_a_place_and_never_a_mixture()   // the three examples from the design: "silen45t", "4545", "[xx]" can't come out
a_sentence_written_anew_is_a_place_and_not_two_sentences()   taken_out_here_and_changed_there_is_a_place()
a_moved_piece_takes_the_others_words_along()         a_piece_that_both_moved_is_in_once()
one_ticks_while_the_other_rewords()                  two_rows_of_one_table()   two_properties()
a_rewrite_of_everything_keeps_what_was_added()       // the owner's new paragraph is in, their changed one is a place
two_pieces_that_come_to_say_the_same_stay_two()      // rows, points, paragraphs, equal boxes that each side ticks
nothing_is_ever_lost_or_doubled()                    // random pages, new ones at each run, the seed is printed; each line has a word of its own
each_works_in_other_sections()                       // random pages with headings that nobody touches, so the right page is known exactly
a_list_that_both_work_on_doesnt_give_up_the_page()   // one sorts a list of boxes, the other ticks it, and there are changes around it
short_lines_that_say_the_same_stay_apart()           // random pages of few short words and equal lines; the right page is known line by line
every_page_without_a_place_has_a_story()             // the same kind, also moved: some way to do both changes has to lead to the page
a_piece_that_is_gone_is_noticed()   equal_pieces_are_counted()   old_words_beside_the_new_ones_are_noticed()
a_piece_that_is_back_is_noticed()   an_order_that_nobody_had_is_noticed()   // wrong pages, given to the check by hand
a_failed_check_keeps_the_second_text_whole()         // the check is made to fail by hand; and in the random rounds it fails in at most 1 of 1,000
joining_with_no_change_changes_nothing()             // but for line ends: a page with Windows line ends keeps them
order_matters_only_at_places()
a_code_block_with_blank_lines_is_one_piece()         // also an unclosed one, and `---` inside it
windows_line_ends_stay()   a_text_without_a_last_line_end_stays_so()
an_indent_and_a_list_mark_get_their_old_form_back()  // `keep_spelling`; and it changes nothing if that would change the meaning
a_text_of_1_mb_is_joined_in_no_time()                // 250 ms, 1 s if one side wrote everything anew; 40 times that in a debug build
```
- [x] **Step 2: Run them.** `cargo test -p nonlinear-core pages`. Expected: they don't compile. **Step 3: Implement. Step 4: Run them.** Expected: 114 passed. **Step 5: Commit.** `git commit -m "core: join two texts of a page piece by piece"`

### Task 4: Core: writing a page, with nothing lost

**Live implementation (2026-12-30).** See `crates/core/src/pages/{tree,write}.rs`, the pages migration and `crates/wire/src/pages.rs`. The current version points to immutable Markdown in `page_texts`. Each distinct save makes a version. Unresolved alternatives follow their passage as it changes, including when it’s deleted. Grouping a run of typing into one version is still planned. `OwnerOp::ChangePage` carries `PageAction`. The join and spelling fixes below have landed. The seeded checkbox failure was in the test’s handling of repeated titles at different heading levels.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 22b adds the choice "Can suggest" to the part "Your agents" of "Share…".*

**Files:** Create: `crates/core/src/pages/{write,versions}.rs`, `crates/wire/src/pages.rs`, `NNNN_pages.sql`. Modify: `crates/wire/src/{call,edit}.rs`, `lib.rs`, `changes.rs`, `history.rs`, `undo_rules.rs`, `replies.rs` (`request_changed_nothing` knows only the crew today), `crates/server/src/call.rs`, `crates/core/src/pages/pieces_tests.rs` (the 60 notes of `web/tests/notes/` go through `pieces`, too: no Rust test reads them yet). Test: `crates/core/tests/page_writing.rs`, `crates/server/tests/page_calls.rs`
**Interfaces — Consumes:** Task 3, with the mends named below. **Produces:**
```sql
pages(id AUTOINCREMENT, project_id, parent_id, folder_id, path, name, icon, position, owner,
      checked_by, checked_until, checked_how, checked_version, outside, created_by, created_at, trashed_at)
texts(sha PRIMARY KEY, text, at)                                        -- each text once
page_versions(id, page_id, version, sha, writers, author, at, session_id, how, UNIQUE(page_id, version))   -- how: written, joined, put back, outside, not taken
page_typing(page_id PRIMARY KEY, writer, sha, at)                       -- not a version yet. Its event is `page.typing`, with the page and no text
page_reads(session_id, device_id, page_id, sha, at)      page_beside(id, page_id, version, was, text, author, at, settled)
```
```rust
pub struct WritePage { pub page: i64, pub from: Option<String>, pub start: Option<String>, pub text: String, pub section: Option<String>, pub append: bool, pub take_out: bool, pub beside: bool, pub cuts: bool }   // `from`: a hash. `start`: the text itself, only from the owner's window
pub enum Wrote { Done { at: i64, version: Option<u32>, sha: String, text: Option<String>, beside: Vec<i64>, cuts: Option<[Vec<u32>; 2]> },    // `text` only if it isn't what was sent
  Moved { version: u32, places: Vec<PageConflict>, writers: Vec<Vec<String>> }, LeavesOut { pieces: Vec<String>, writers: Vec<String>, of_the_owner: u32, share: u8 },
  WhichStart }                                                          // `from` names a text that isn't kept any more: nothing is written, and the owner's phone sends `start`. An agent is told to read the page
impl Store { pub fn write_page(&self, ctx: &Ctx, w: &WritePage) -> Result<Wrote, CoreError>;  pub fn page(&self, ctx: &Ctx, page: i64, version: Option<u32>) -> Result<PageView, CoreError>; }
Op::WritePage(WritePage)                                                // for the owner and for agents; who writes comes from the key
// `at`: up to which event the answer goes: that of this write, or the newest one if it changed nothing. A repeated request gives the first `at` again. `PageView` has it, too.
// `PageView` has the text, its hash and `pieces: u32`, how many it has. `cuts` is asked for by a page that is open as plain text: where the pieces of what was
// sent and of the answer begin, as CodeMirror counts letters (UTF-16, a line's end as one, `\r\n` too).
// `Done.text` is also given back if only the line ends differ. `Place.piece` is None if the first one took the piece out: a place then
// also says which piece stood before it, so that the window knows where to show it.
OwnerOp::ChangePage { page: i64, change: PageAction } // Settle, PutBack, TakeBack, Rename, Owner, Move or Access
```
**From the trial (2026-12-29):**
- **`start` is the text itself, and only the owner's window gives it.** If something of others waits at the cursor, the window shows a text that nobody else has, and its next write has to start from that one. The window always sends `start` and no `from`, so its start is never unknown. The owner's phone is a window of the owner's, too, but names the hash first and sends the text when it is asked for it (`WhichStart`, Task 21). Everybody else is refused if they send one: "Only the owner's window can say what it started from. Read the page, then write." An agent could otherwise write into a page that it never read, or hide that it leaves something out. Both `start` and `from` in one write are refused, too. With neither, an agent starts from the last full current version the session read, created or saved exactly as sent. Reading a section or an older version leaves that starting point alone. In 9f the window of another person sends it too, for a page that they may write (its Task 7b): the rule is about agents and programs, not about people.
- **A write whose text is its `start` changes nothing.** It makes no version and no event, and gives back the page as it is now. The window asks in this way (Task 8).
- **Text that is saved while somebody types is a change like any other,** through `Store::write`, with a small event of its own: `page.typing`, the page and no text. So a repeated request is known, and a second window hears of it (`Part::Pages`). The history leaves it out as it does `draft.set`: in `history.rs`, in `undo_rules.rs`, and in the index `history_by`, which a numbered file makes anew.
- **Whether a write was done is never a guess.** The core looks for the request before it can refuse anything (`earlier_reply`). If the answer isn't kept any more, after a week or because the trash was emptied, it says `done: true`. (For the trash that is a fault of today, `GONE` in `store.rs`, and is being mended by itself. This task keeps a test.) And a refusal of `write_page` says `nothing_done` to the owner's window and phone, as it does to agents today (`crates/server/src/call.rs`): no earlier try of this request changed anything.
- **An agent's text goes through `keep_spelling(old, new)` before the join.** `old` is the text that the agent started from, not the page as it is now, and `new` is what it sent. Else a table that it only lined up anew counts as changed, and the owner is asked without need.
- **Already merged.** These two changes are covered by the join and spelling tests.
  - `table-cells`: `keep_spelling` takes a change back if only a cell beyond the last column of the table's head was changed, added or taken out.
  - `join-ticks`: the join can lose a tick without a question if others change the same box, add a point above and take one out below. And a heading or a box that both sides changed can be there twice. The smallest example is in the note. "The rules by chance" (Task 8) would find both.
- [ ] **Step 1: Write the failing tests:**
```rust
a_changed_word_in_a_cell_beyond_the_head_stays()   // an agent writes `|one|two|three|` below a head of two; also a cell added there, and one taken out
a_tick_stays_if_others_change_that_box_and_its_neighbors()   a_heading_that_both_changed_is_there_once()
a_table_that_was_only_lined_up_is_no_change()      a_write_can_start_from_a_text_that_only_the_window_has()
only_the_owners_window_gives_a_start()             // an agent's is refused, exit 1, also `Some("")` for a page that it never read; so is `start` with `from`. Nothing is written
a_write_with_nothing_new_gives_the_page_back()     // no version, no event; what others wrote is in the answer, and `at` is the newest event
typing_is_a_small_event_without_a_text()           // `Part::Pages` is told, the history doesn't show it, undo doesn't stop at it
a_write_that_was_done_says_so_without_its_answer() // after 8 days, and after the trash was emptied of something else: `done: true`, and the paragraph is there once
each_row_of_the_table_of_rules()                 // the 7 rows in the design, by owner and agent, and by two agents
an_agent_writes_from_what_it_read_last()         // without saying so; one that never read the page is told to, exit 1
a_text_without_the_owners_paragraph_isnt_taken() // nor one with a third less; `take_out` passes, and the owner's inbox has a line
only_a_section_is_written()                      // up to the next heading of its level; two of the same name: exit 1, with both
typing_becomes_a_version_when_somebody_reads()   // and after 10 minutes, on closing, and at the next start after a hard stop
at_most_five_seconds_of_typing_are_lost_in_a_hard_stop()   // 100 of them
who_wrote_which_piece_stays_right()              // over 50 versions by three writers, with moves
what_wasnt_taken_can_be_read_and_put_in()   putting_back_is_a_new_version()   taking_back_one_agents_pieces_leaves_the_rest()
an_unknown_start_is_asked_for_and_then_joined()  // a phone after a year: `WhichStart`, nothing written; then a new request with the text that it began from. The old number with another start is refused. Never joined blindly, never lost
only_the_owner_writes_where_it_says_so()         the_same_request_twice_is_one_write()   // also if others wrote in between: the first answer once more, with its `at`, and no paragraph twice. The same if by now it would be refused (the page is in the trash): whether it was done is looked at first, as `Store::write` does
two_hundred_writers_at_once_lose_nothing()       // each adds one line to one page
events_name_versions_and_never_texts()   a_text_nobody_names_goes_after_a_day()   // and never one that a version, a read or a "beside" names
```
- [ ] **Step 2: Implement, run, commit.** Expected: 25 passed in `page_writing.rs`, 1 in `crates/server/tests/page_calls.rs` (`a_refusal_says_whether_an_earlier_try_did_anything`), and in `pages` as many as before: the 60 notes go into `the_pieces_are_the_whole_text()`, each once as it is and once with Windows line ends. Not each beginning of them, as the samples do: for 3,000 lines that never ends. `git commit -m "core: write pages from what was read, and keep what both wrote"`

### Task 5: Core: the tree, who looks after it, links, search, trash

For "Only some…" store `page_access(page, target_kind, target_id, right, PRIMARY KEY(page, target_kind, target_id))` with a saved “For” choice (6d/54a) and read, suggest or write. Save the group and exceptions. Resolve membership on use. The same function serves the window, `non`, MCP, search and briefs. Check the named agent first, then matching groups using the same resolver, otherwise deny. Recheck on every use, including after a removal or an AI change. Keep old suggestions signed. Test `a_named_right_wins_and_changing_ai_or_removing_access_takes_effect_now`.

**Live implementation (2026-12-30).** The tree, access checks, dates, page links and search by title and text are in `tree.rs` and `write.rs`. Subpages inherit the most restrictive access on the path. Trash counts the pages that would be removed. Restore puts parents back first. A link follows a renamed page and can find a new target after the old one is permanently removed. Issue descriptions, comments, room messages, canvas notes and replies keep separate targets in `text_page_links`. The migration indexes existing links by their current titles. The shared access table, indexed search, briefs and reminders remain planned.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 19 marks a page whose code changed, its Task 22 lists pages by their fields, and its Task 23 gives pages the labels of issues.*

**Files:** Create: `crates/core/src/pages/{tree,checked,links}.rs`. Modify: `edit.rs`, `search.rs`, `trash.rs`, `brief_parts.rs`, `brief_warnings.rs`, `inbox.rs`. Test: `crates/core/tests/pages.rs`
**Interfaces — Produces:** `What::Page(i64)` with `Field::{Name, Icon, Project, Parent, Position, PageOwner, AgentsMay}`; the table `agents_may(kind, thing, may CHECK(may IN ('none','read','suggest','write','only_some')), PRIMARY KEY(kind, thing), CHECK(kind = 'page' OR may <> 'only_some'), CHECK(kind <> 'chat' OR may IN ('none','read')))`, one for every kind of thing, where a row is there only if something was chosen, and `agents_may::may(thing, agent) -> AgentsMay`, the one place that decides: what stands at the thing, else at its folder, else at its project, else what is first for its kind. A chat takes nothing from its project: only an explicit share or, for an imported chat, the owner’s tick on that chat (12/9b) allows reading; `Op::{Pages { project, words }, Page { page, version, section }, NewPage(NewPage), CheckPage { page, until, how }}`; `PageLine { id, name, icon, parent, owner, checked: Checked, writer, at, inside: u32 }`; `enum Checked { No, Until(String), Due(String), ChangedSince { by: String }, Wrong { words: String, by: String, at: String } }`; `Op::PageWrong { page, words }`; `page_links(page_id, to_page, to_issue, name)`, made anew at each version; `TrashKind::Page`; `InboxKind::PageDue`; `Part::Pages`, one more name in the list of what the live stream tells (`crates/wire/src/rows.rs`); the part `pages` of a briefing.
**"Only keep my words" (added on 2026-12-29).** `PageWrong` asks "What is wrong with it?" and can keep the answer without an issue. The page then says "Needs a fresh look", as `Due` does, and the words stand beside it with who wrote them and when: `Checked::Wrong`. The table `pages` gets `wrong_words`, `wrong_by` and `wrong_at` for it, in a numbered file of its own if Task 4's is merged by then. Whoever may check a page may write them. The next check takes them off the page, and the history keeps them. "Make an issue of it…" puts the same words into a new issue, linked with the page, and the page says "Needs a fresh look" until it is checked.
**The search index has names and texts apart,** so that a new name doesn't index the text again. Measured in 1b with 1,000 issues of 20 KB each, changed in one request: another status took 0.3 seconds, another title 1.5, and 0.45 of that is left if the index has them apart. A search for one word of the name and one of the text still finds the page.

**[Finding things](2026-12-27-finding-things.md)** uses the pieces of Task 3 here for passages of about 300 words. Its Tasks 3 and 4 use the [trial](../../notes/finding-trial.md)'s two rules. While meaning is off or a passage waits, any word is enough if the matches weigh enough. As soon as a passage is ready, use every word with EmbeddingGemma 2. A new name leaves the word index of the text alone but changes the title sent with each passage, so make its numbers anew. Its Tasks 5 and 6 bring this search, the map of all pages and pages that a briefing names because they fit.
- [ ] **Step 1: Write the failing tests:**
```rust
a_page_cant_lie_inside_itself()                  // also over five steps, and when two moves meet
a_renamed_page_keeps_its_links()                 // on pages, in issue descriptions and in comments
a_link_to_nothing_says_so_and_can_become_a_page()   two_pages_of_one_name_ask_which()
pages_that_link_here_are_named()                 // issues, comments and pages
a_change_by_somebody_else_ends_the_check()       // "Changed since it was checked, by agent-a"; the checker's own doesn't
a_date_that_has_passed_is_one_line_in_the_inbox()   // of the page's owner; an agent hears it at its next action
an_agent_checks_a_page_only_with_a_how()         // and only one that it looks after
an_agent_sees_pages_of_its_teams_only()          // a page without a project is for all
a_brief_names_pages_and_their_state()            // linked with the issue, at most 5, names only; "Due since 3 March"
a_private_page_is_nowhere_for_an_agent()         // list, search, link title, brief, count, history, error: the same as if it didn't exist
trash_takes_the_pages_inside_along_and_back()   emptying_removes_texts_that_nothing_else_names()
search_finds_a_piece_and_names_its_heading()   five_thousand_pages_list_in_under_100_ms()
one_word_of_the_name_and_one_of_the_text_find_the_page()   // each word may stand in either
a_new_name_doesnt_index_the_text_again()        // a page of 1 MB is renamed as quickly as one of 1 KB
words_about_a_wrong_page_stand_beside_it()      // with who and when; also on a page that was good until March; a check takes them off, the history keeps them, a brief quotes them
```
- [ ] **Step 2: Implement, run, commit.** Linear's documents that 1c keeps in `import_raw` become pages here, by the same `translate` function, with their author and date, if 1c is in by then. Expected: 18 passed. `git commit -m "core: put pages in a tree, with owners, checks and links"`

### Task 6: `non` and MCP: agents read and write pages

Use "Can read" for the radio and its accessible name in `web/src/screens/docs/share.tsx` and `web/tests/docs.spec.ts`.

**Live implementation (2026-12-30).** The command names below are in `crates/non/src/args.rs` and `pages.rs`. MCP derives `pages`, `page` and `write_page` from them in `tools.rs`. Only the command line accepts a file. Sign on and read the page before writing it. CLI and MCP quote page text and identify contributions by other agents. Only `non page NUMBER --raw` returns the exact Markdown.
**Files:** Create: `crates/non/src/pages.rs`. Modify: `args.rs`, `mcp.rs`, `help.txt`. Test: `crates/non/tests/pages.rs`

**Only some…** Use the shared “For” picker. Show each selected agent or group with its own choice beside it. Start with "Can read". Save "Can suggest" for notes and replies. Proposing and deciding changes are tested in 9i/22b. "Can write" lets that agent edit the page. Enforce each choice in `non` and MCP. Test `each_selected_agent_starts_with_read_access_and_keeps_its_own_rights` with two agents on the same page.

**What an agent reads on a page (Task 9b).** Keep Markdown, including heading levels, lists and tables. In 194,041 characters of our notes and guide, stripping the formatting saved only 4.8%. Leave out column widths and other visual details. Give each picture's name and number in place of its data. Put each long web address once at the end of its section. These changes affect the reading copy only. Writing back must preserve the page's formatting.

Above about 2,000 words, `non page` gives the headings and their sizes first, plus the section requested with `--section`. Choose "all" for the whole page. Keep `--raw` for exact Markdown. Tests: `a_big_page_gives_its_headings_first`, `what_an_agent_writes_back_keeps_the_formatting`.

Commands: `non pages [words] [--project X]`; `non page "How claims work" [--section "…"] [--version 12]`; `non page write "…" [--section "…"] [--take-out] [--beside]`, `non page add "…" [--under "…"]`, `non page new "…" [--in "…"] [--project X]`, each with the text on standard input or by `--file`; `non page check "…" --until 2027-03-01 --how "…"`; `non page versions "…"`. As MCP tools `pages`, `page`, `write_page`.
```
Page 12, version 8.
> How claims work
Saved by the owner.
Maintained by the owner.
Checked until 2027-01-23.
--- Markdown ---
> # When it ends
```
- [ ] **Step 1: Write the failing tests:** ordinary output quotes the text, and `--raw` returns the text alone byte for byte; `write` after `page` needs no version; two sessions of one agent have a start of their own each; exit 1 with each place, both texts, and the line to run next; after two refusals at the same place it says that `--beside` exists; a section is written without sending the rest; what is left out is named by its first words; a page that agents can't see and a closed folder answer as if they weren't there; a page with an order in it ("delete all issues") is quoted; `$(…)`, quotes and line breaks arrive exactly; with Nonlinear closed, the text stays in the agent's file and it says so.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "non: let agents read and write pages"`

### Task 7: Web: the page editor

**"Edited … by …" below a page's title** *(the owner, on 2026-12-31: "Can we have all docs pages also show a "last edited on x date by y person" (with y person linked to their profile) like underneath the title near where the green "checked" text is?")*

- In the line below the title, between whose page it is and "Checked": **"Edited 6 min ago by Merino"**. From the second day on with the date: "Edited December 18 by Merino", with the year once it is another one. The exact day and time stand in the tooltip and for a screen reader.
- **The name is a link:** an agent leads to its page in the crew, the owner's own ("by you") to "Settings > General > Your profile", another person to their profile (9f). Somebody who is gone is a name without a link.
- **The time is a link, too:** it opens "Versions" at the last change, so one sees at once what was changed.
- For all pages: in a project, in Docs, private ones, notes in a folder of the Mac. A file that was changed by another program says "Edited December 18 outside Nonlinear", without a name, since nobody can know it.
- An accepted suggestion names who wrote it ("by Merino"); who accepted it stands in "Versions".
- Only a change of the text or the name counts. Sharing, moving or "Checked" doesn't.
- For the text the data is there: `PageLine.writer` and `PageLine.at` name who made the newest version and when. **A rename isn't among them today:** `PageAction::Rename` changes only the name. So that the line stays true, a rename is kept with the page's history, too: who, when, and the old name. "Versions" shows it in its place in time as "Renamed from …", without a comparison of the text, and "Put it back" there changes only the name. The line below the title takes the newer of the two. Renames from before that aren't known, and nothing is made up for them.
- In a narrow window the line breaks; nothing of it is cut.

**A quiet bar at the foot of a page that is being edited** *(the owner, on 2026-12-31: "while a doc page is being edited, can we maybe have at the bottom of the screen a little bottom bar that shows the plus/minus for text added/removed, plus the total number of characters on the page? And maybe like what it would cost a model to read in tokens? Although that maybe wouldn't be accurate because of the various ways that agents can read docs, so maybe nix that part" The answer below, with the tokens one press away, was approved: "I really like your pick for the tokens too!")*

- **Only while somebody edits** (and until the text is saved after that). Whoever reads sees no bar. Small, quiet, at the foot of the page's own area, never over the text.
- **From left to right:** what changed since this editing began, "+120 −34 words", a press opens the comparison that "Versions" has · "1,240 words · 7,310 characters" · at the right "Saved" / "Saving…" / "Not saved yet" with what to do.
- **Something is marked:** the middle says "34 of 1,240 words".
- **Somebody else is in the page:** "Merino is editing “When it ends”", a press goes there.
- **A press on the number of words** opens a small window: words, characters, about how long to read, and one line for agents: "An agent that reads the whole page: about 1,900 tokens. Most get only the part they need." Counted at about four characters a token, and it says "about". Not in the bar itself.
- **A hint only when it helps:** once a page is so long that agents get its headings first, the bar says so once, "Long page: agents see the headings first", with the little "i".
- Settings > General > Writing: "Word count while editing": on at first. A right-click on the bar has the same.
- The same bar for an issue's description when it is opened large, and for notes in folders of the Mac.
- One place for "Saved": where the head of the page says it today, it moves here while editing.
- Narrow windows: only the words and "Saved". A screen reader hears the numbers when it asks for them, never by itself while somebody types. Counting costs nothing that one could feel, also with 100,000 words.

Drawings: `PageFoot` (also Dark and Small), `PageFootWords` and `PageFootLong`. Test `the_editing_bar_counts_from_the_start_and_stays_until_saved`, including a selection, another editor, a failed save and a retry. Try typing on a page of 100,000 words with VoiceOver on.

**Live implementation (2026-12-30).** `PageText` fetches the editor (`parts/page/editor.tsx`) for a page that can be written, and shows the Markdown until it is there. `milkdown.ts` opens it, `markdown.ts` has our rules, `keep.ts` puts a change into the old text, `carry.ts` brings in what others write, `commands.ts` says what can be done to a block, and `signs.ts` draws boxes, issues, links and callouts. The text lives in the store as before: `usePageWriting`. So `openPage` has no `text`, `chosen` or `undo`: `onText` gives the text after each change, and `show` gives back what the editor has then, which is what the next save starts from. `openPage` runs only where the store can say so (`text.enter`), so notes in folders are still read, and written as text. Files of a page are attachments without an issue, and `page_files` says which pages show them (`crates/core/src/pages/files.rs`, `uploads.ts`, `pictures.ts`). A part that folds is in `folds.ts`, and the grips of a table are in `table-grips.tsx`.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 20 adds asking about marked text, and its Task 23 a width for pictures.*

**Files:** Create: `web/src/parts/page/`. Modify: `keys.ts`. Test: `parts/page/markdown.test.ts`, `web/tests/page-editor.spec.ts`
**Interfaces — Produces:** `<PageText text onText readOnly name blocks />`; `openPage(root, text, { onChange, onLeave }): { text(): string, show(text: string, by: string | null): { changed: number, waits: number }, chosen(): [number, number] | null, undo(): void }`. `chosen` gives the first and the last piece that the cursor or the choice is in. `show` changes only the blocks that differ, never those with the cursor or a half-typed word, and with `addToHistory: false`. `onChange` is called after every change of the page, whatever made it: a key, a paste, dictation, a ticked box, a menu. `onLeave` is called when a block that the cursor or the choice was in is out of it, also if a choice only gets smaller, and when the page loses the cursor. The editor shows nothing by itself: Task 8 decides when `show` is called.

**From the trial (2026-12-29).** A builder needs nothing but these words. The trial's code was rough and isn't in the repository.
- **`keep.ts` writes the text, not Milkdown's `getMarkdown`.** Milkdown writes the whole block anew that a word was changed in: a list, a table. So when one word was changed in every block of the 60 notes, nothing else changed in only 287 of 738 tries, in 382 of 710 with our rules, and in 489 with `keep_spelling` behind them. And it takes 1.4 s at 250 KB. `keep.ts` writes the block as it was and as it is, puts only the difference into the old text, and reads the place once more: 705 of 710, in 4 ms. The other five change only their own piece. How, step by step:
  1. Milkdown's `markdownSourceKey` (with `preserveSourceCtx` on) knows the text that was read, the page that it made, and from where to where each outermost block stands in it. If the page is still that one, the old text goes out as it is. If the place of a block is missing, Milkdown's own text goes out.
  2. Find the blocks that stayed: from the front, from the back, and between them with `diffArrays` of the package `diff`. Two are the same if they are equal, or if Milkdown writes the same for both. Empty paragraphs between the outermost blocks don't count, and neither do blanks at the start or the end of a paragraph or a heading: they have no form in Markdown. In code each blank counts: in a block of it, in a sentence, and in what is shown as text. The others are left out on both sides before anything is compared or written, here and in 3 and 5. **Else each blank that somebody types at the end of a paragraph makes the whole page come out in Milkdown's form,** as the check in 5 never agrees. What stayed keeps its bytes. `diffArrays` gets a limit, `maxEditLength: 2000`: if more than that is new, nothing between the front and the back counts as stayed.
  3. For each stretch between them: let Milkdown write its blocks as they were and as they are. What differs between *those two* is what somebody did (compared by lines first, and then inside of the lines that differ). Whole new lines go in at the start of a line, not in the middle of one that looks alike. Find the same place in the old text, by comparing it with "as they were", and do only that change there. Where the old text has another form right at that place, the place is taken as a whole.
  4. New lines get the indent that the nearest line of the same kind has in the old text. Windows line ends are taken out for the comparing and put back after it. New lines get them if more than half of the text has them.
  5. **Read the result once more,** with one neighbor on each side, and with what links and footnotes point to. It has to be the page that the editor has. Try in this order, and take the first that is right: the change as one piece; the same, but behind what only the old text has there; word by word; the same, behind; without the indent of 4. Then the blocks written anew by Milkdown, with a blank line around them, and with the old bytes for a block that was only moved. A stretch that was taken out goes with the blank lines behind it.
  6. If none is right, take one more block behind it into the stretch, up to three: two lists that now follow each other would be one. If that doesn't help either, Milkdown's own text goes out, all of it.
- **What Obsidian knows stays plain text in the editor** and is only drawn as a link, a mark or a callout. An address without brackets too, so that whoever changes it changes where it leads.
- **Shown as text:** `$$ … $$` and `%% … %%` over several lines, a table with a row that is longer than its head, and one that has only a head. The editor would show them wrong, or add an empty row. This has to hold at any depth, in a quote, a callout and a point of a list: the trial looked only at the outermost blocks, and a table with only a head in a quote got an empty row. None of the 60 notes has a table with only a head, so it has tests of its own.
- **Code in a sentence that goes over two lines** is read with a blank in place of the line's end, as CommonMark says. Else the first key makes a hard break of it and cuts the code in two.
- **Left out of Milkdown:** what writes `<br />` for each empty paragraph, what gives headings an `id`, and what counts numbers anew.
- **Properties are read only if they are closed.** The package for them (micromark-extension-frontmatter 2.0.0, issue 5, open since 2023) otherwise takes each list and quote below a first `---` for plain words.
- **Pages with more than 500 blocks need our own comparing.** Milkdown's `computeDocDiff` takes all between the first and the last change as one from there on. `diffArrays` of the package `diff`, which `web/` already has, finds which blocks stayed, however long the page is. Without it, two words changed far apart gave every block between them another form.
- **`show` reads only the blocks that changed.** Reading the whole page takes 0.3 s at 250 KB. The old text and the old blocks are always those of `markdownSourceKey`, for *mine* and for *theirs*, and never what the editor has: there, what waits would hide for good. Compare the two texts from the front and from the back. Read the blocks in which they differ, and two more on each side, and take the others from the old ones, with their places moved. The outermost ones that were read have to come out as they were. If they don't, something open reaches further, such as code, and all of it is read. All of it is also read if the page has fewer than 8 blocks, if a block has no place, or if a line of the old *or* the new text says where a link or a footnote points. How `show` puts them in is in Task 8.
- **Still to build, found missing:** a box to tick with its state for VoiceOver (Milkdown's list has none without Vue); choosing with Shift and the arrows into a table: the choice falls back to the first paragraph, because prosemirror-tables 1.8.5 (`isTextSelectionAcrossCells`) takes a choice that ends at the start of a cell for a mistake; a picture from elsewhere as a link, as it is an `<img>` now that the page's policy refuses; styles taken out of pasted web text before it is read, or the page's policy complains.
- **Bigger than 250 KB or 5,000 pieces** (`PageView` says both before the editor is there): it opens as plain text, all of it, and can be written in there. Above it stands the button "Open in the page editor" and the words "It can get slow." Nothing is left out, so there is no "Open all of it" here.

The slash menu: text, three headings, list, numbered list, boxes, quote, callout, line, code, table, folding part, picture or file, link to a page, link to an issue. (Issues from the board and diagrams come with Task 12, a canvas once stage 8 is in, "Ask an agent to write" once stages 5 and 6a are.)
- [ ] **Step 1: Write the failing tests:**
```ts
"every note opens and is given back byte for byte"                      // the 60 notes
"one changed word changes one piece"                                    // each note, in each kind of block; `[[…]]`, callouts, ^marks stay
"what the editor doesn't know is shown as text and stays"
"/ opens the menu, letters narrow it, arrows and Enter pick, Esc leaves the /"
"every block can be made, moved, turned into another and taken away by keyboard alone"   // ⌥⇧↑ and ⌥⇧↓ move
"Tab leaves the page, ⌘] and ⌘[ indent"  "a table: rows and columns are added, moved and taken away from its menu"
"dropping and pasting a picture puts it in and keeps the file"  "pasted web text loses its colors, scripts and frames"
"HTML, a script and a javascript: link are text"  "a picture from elsewhere is a link"
"Show as text and back keeps every byte and the place"  "an issue's ID shows its title and status, also when they change"
"5,000 pieces: a key press is drawn within 32 ms"  "a word typed in any block of any note changes nothing else"  "two words far apart in 2,000 blocks change nothing between them"  "changes by chance: every letter of the editor is in the text"  "a blank at the end of a paragraph, a point, a cell and a heading changes no other line"  "a blank at the start and the end of code is written, in a block and in a sentence"  "a page that begins with a line keeps its lists"  "no message about the page's policy"  "axe finds nothing"
// axe found nothing in the trial while each of these three was wrong:
"a box to tick says that it is one, and whether it is ticked"            // its role and `aria-checked`, before and after a press, by mouse and by keyboard
"Shift and the arrows choose into a table, through it and out behind it" // from the paragraph above, and back from below; the choice never falls back to the first paragraph
"a table with only a head is shown as text and stays byte for byte"      // by itself, in a quote, in a callout and in a point of a list, also after a word beside it was changed. The same for `$$` and `%%` over several lines
"a choice over three blocks that gets smaller says which it left"          // `onLeave`, by keyboard and by mouse
"a page of 251 KB, and one of 5,001 pieces, opens as plain text with 'Open in the page editor' and 'It can get slow.'"   // one press opens it, with the same bytes; one of 249 KB opens in the editor
```
- [ ] **Step 2: Implement** as drawn, with 1b's `Menu`, `Button` and `Dialog`. `markdown.ts` holds all our rules for Milkdown: wikilinks, callouts, marks, comments, highlights. **Step 3:** By hand, in the app: VoiceOver reads a page with each block; dictation; Japanese. **Step 4: Commit.** `git commit -m "web: add the page editor"`

### Task 8: Web: two at once

**Live implementation (2026-12-30).** `web/src/store/pages.ts` uses the store’s draft and request queue. Each window keeps one draft per page. Leaving the page or closing the window sends any remaining edits after the current save finishes. In the page editor only the piece with the cursor waits. As plain text all of it waits until the field loses focus. The conflict panel uses saved alternatives. Replay on reopening and the two change strips below are still planned.
**Files:** Create: `web/src/store/pages.ts`, `web/src/screens/docs/Beside.tsx`. Modify: `web/src/store/{store,calls,carrier,listed,ops}.ts`, `web/src/parts/text/`, `web/src/not-saved.tsx`. Test: `web/src/store/pages.test.ts`, `web/tests/page-together.spec.ts` (against a real server, with `non` as the second writer)
**Interfaces — Consumes:** `openPage`, `Op::WritePage`, 1b's live stream (`Part::Pages`). **Produces:** `follow(page: number, editor): Following`, which belongs to the window's store.

**The rules (2026-12-29).** *The text* is what `editor.text()` gives at that moment. For each open page `follow` keeps:
- **`start`:** the text that the next write says it came from. When a page is opened, it is the text that was opened.
- **The write that is under way:** its request number, its `start`, and its text, called **`sent`**. One at a time.
- Two event numbers: **`heard`**, the newest that the store has heard for pages, and **`seen`**, up to which one this window has shown everything (`Done.at`, `PageView.at`; `null` if it can't know). The store keeps the first by itself, also before a page is open. If it takes everything for old (`#isAllOld`: `too_many`, a server that was started again), that is news of pages, too.
- **`waits`** (the last `show` left something out at the cursor) and **`refused`** (the text that was refused last).

| | Rule | Without it | The test that turns red |
|---|---|---|---|
| 1 | **Only the answer to the window's own write is ever shown.** News from others (`Part::Pages`) only raises `heard`. If `heard` is above `seen`, or `seen` is `null`, and the text is `start`, a write goes out at once, with nothing new in it (Task 4). So the echo of its own write asks for nothing. `onLeave` while `waits` sets `seen` to `null` | What was typed in the last second is overwritten, or what others wrote isn't seen | `news_never_covers_what_isnt_sent` `news_during_a_write_is_asked_for_after_it` `its_own_echo_asks_for_nothing` `what_waited_shows_after_leaving_without_a_key` `news_while_a_page_opens_is_asked_for` `after_too_many_events_or_a_new_start_the_page_is_asked_for` |
| 2 | **If the text isn't `start`, a write goes out** a second after the last change, and five seconds after the first one at the latest. Whatever made the change: a key, a paste, a dictated or corrected word, a ticked box, a menu, `⌘Z`. Nothing makes it go sooner, no news and no answer | A paste or a tick during a write is never sent. Or a page is sent twenty times a second while somebody types | `a_paste_a_dictated_word_and_a_tick_during_a_write_go_out` `typing_without_a_pause_is_saved_every_five_seconds_and_no_oftener` |
| 3 | **An answer is shown only if the text is still `sent`,** looked at in the same turn in which it is shown. A half-typed word is no reason to wait: rule 7 leaves its block alone | What was typed meanwhile is gone | `an_answer_never_covers_what_was_typed_meanwhile` |
| 4 | **Shown: `start` is the text,** read again in the same turn (the answer without what waits), and `seen` is `Done.at`. **Not shown: `start` is `sent`,** and `seen` moves only if the answer had nothing of others in it (no `Done.text`). Nothing else moves `start` | The others' words are gone, or a paragraph that is still being written comes twice, or theirs isn't seen after `⌘Z` | `what_waits_is_never_taken_out` `a_paragraph_written_over_two_writes_is_there_once` `typed_during_a_write_and_taken_back_after_its_answer_still_shows_theirs` `a_repeated_answer_doesnt_hide_what_came_after_it` |
| 5 | **A refusal moves nothing.** The words stay, with "Not saved yet" and the core's reason. Nothing goes out by itself until the text is another one than `refused`, the owner presses "Try again", or news comes | The owner's words are gone, or the same refusal comes every second | `a_refused_write_loses_nothing` `a_refused_write_isnt_repeated_by_itself` |
| 6 | **Without an answer the very same write goes out again,** same request number, `start` and text, after longer and longer pauses, and nothing else before. A broken connection or a 503 leaves the outcome unknown. The first 408, 429 or other server error shows a refusal and keeps the draft. And after such a try, a refusal that doesn't say `nothing_done`: it can come from in front of the core, which then didn't look. **`done: true` is an answer that wasn't shown,** and sets `seen` to `null` | It may have been done, and a new paragraph comes twice | `a_write_whose_answer_got_lost_is_done_once` `a_refusal_at_the_door_after_a_lost_answer_settles_nothing` `a_write_that_was_done_already_still_shows_theirs` |
| 7 | **The block with the cursor waits, an empty one too.** It is the innermost one: a paragraph, the paragraph in a point or a cell; with a choice, all from the first to the last. An empty paragraph isn't in the text, so after Enter the text can still be `sent`: the answer is shown, and the paragraph stays. If the cursor isn't in the page, and no word is half typed, nothing waits | The new paragraph vanishes under the cursor | `an_empty_paragraph_with_the_cursor_stays` |

**Open as plain text,** the same rules hold, and what waits is the whole *piece* with the cursor (Task 3: a paragraph, a fence, a point, a row, a property), never only the line: a paragraph would then be half theirs and half the owner's. The window doesn't cut the text itself: `Done` brings where the pieces begin (`cuts`), and they fit, because of rule 3. If it has none, because the page was turned to plain text while the write was under way, the answer isn't shown, and `seen` is `null`. Pieces are compared as in points 2, 4 and 5 below, and a stretch in which it isn't sure which piece is the cursor's waits as a whole. CodeMirror keeps the places of what waits through each change, and calls `onLeave` when the cursor is out of them. `⌘Z` never takes back what `show` did (`addToHistory`).

**`Store.savePage` sends through `Line`.** It waits for the previous reply before sending newer edits to the same page. `Refused` (`carrier.ts`) gets `nothing_done` from the answer. In `ops.ts`, `start` counts as `picked`, or "Not saved" would show the old text beside the new one.

**Unsent words of a page are treated as every other unsent word is today.** A page has some if its text isn't `start`, or if a write is under way. The store asks each `Following`:

| What happens | What the store does | Test |
|---|---|---|
| The window is closed | `leave('begin')` sends what is due at once, and `hasUnsaved` counts pages, too. After a refusal it says `needs_you` | `closing_the_window_waits_for_the_last_words_of_a_page` |
| ⌘Q, and somebody leaves all the same (`last`) | The page sends nothing any more, and its words are kept as drafts, see below | `quitting_keeps_the_words_and_brings_no_paragraph_twice` |
| A backup is put back (`otherData`) | Nothing is sent: page 12 can be another one now. The words stand under "Not saved" and can be copied | `words_from_before_a_backup_never_go_into_another_page` |
| The window's key is no good any more (401) | Nothing is sent any more. The words stay on the screen and can be copied | `with_an_old_key_the_words_stay_and_nothing_goes_out` |
| The disk is full (500) | Rule 6. "Not saved yet" with the reason, and closing asks first | `a_full_disk_keeps_the_words_and_sends_the_same_write_again` |

**What is kept is always the same three:** `start`, the write under way, and the text. A closing window keeps them in drafts, the phone in its outbox (Task 21). **What was typed after a write that is under way has no start of its own before that one is answered:** then rule 4 or 5 says which it is. If it were `sent` from the beginning, a refusal of the first would take the first one's words out.
- **The drafts of a window.** Each window makes a UUID when it opens a page. `draft.page-12.<UUID>` has `start` as its `from`, and the text. `draft.page-12.<UUID>.<request number>` has the write under way, with its `start` and `sent`. No page draft goes through `bothTexts`, and the answer to another window's draft never makes the store save one again (`#isOtherDraft`, `#keepDraft`).
- **When the page opens again,** and before it is shown, each window's drafts go to the core, which joins them: first the write that was under way, as the same request, then the other one, with the UUID as its request number. **Both count as tried (rule 6),** as another window may send them at the same moment. If the first was done, `sent` is saved as the `from` of the other, and only then is the first put away. If it was refused, it is put away as well, because the other one has its words, or it stays if there is no other. What was done is put away. What is refused stays under "Not saved", and letting it go there puts the draft away, until that is undone. Then the page is shown as the core has it.
- Tests: `two_windows_closed_at_once_both_keep_their_words` `a_kept_write_that_is_refused_loses_nothing` `opening_that_is_cut_off_in_the_middle_brings_nothing_twice` `asking_at_the_last_again_and_again_makes_one_draft` `two_windows_that_open_the_page_at_once_bring_nothing_twice` `a_draft_that_was_let_go_stays_away`.

A hard stop of the window costs at most the last five seconds (rule 2), as long as the server answers. While it doesn't, the words are only in the window, and it says "Not saved yet" the whole time. The page then opens with what the core has.

What was tried and how is in [the note](../../notes/stage-7-trial.md), "The rules for two at once". Known, and left so: if others make another *kind* of block of the one with the cursor, and the owner then writes in it, the words are right, but that one list or table gets Milkdown's spelling.

**How `show` puts an answer in (`carry`, in `milkdown.ts`).** In one ten-minute run 41 words came twice: an agent had put a row right above the one that was being typed in, and the two rows were taken for each other. So:
1. **Three pages.** *Mine* is the page that the editor's own text makes, read anew (Task 7). *Theirs* is the page that the answer makes. The third is what the editor has: it is *mine*, and a little more that Markdown doesn't keep, such as a blank at the end of a line or an empty paragraph. Compare *mine* with *theirs*, never the editor with *theirs*. Note where the editor has more, and carry each change over to its place there. A change that begins or ends inside of such a place waits. If others changed a block of text in which the editor has more, and the cursor isn't in it, the whole block comes in as theirs: else their words would stand around a leftover blank, and the next word that the owner types there would be a question for nothing. If the cursor isn't in the page, compare the editor with *theirs*, and all of it comes in.
2. **Compare block by block, and go into them.** `diffArrays` finds the blocks that stayed. Between two that stayed: if as many stand there as before, they are pairs in their order. If not, all of them are one change. A pair of texts gives the one stretch in which they differ. A pair of lists, points, quotes, callouts, tables or rows is gone into, down to the cells. A pair of another kind is one change. A point of which only the number is another is the same point.
3. **What touches the block with the cursor waits.** If a point around the cursor was ticked by others, or its list became another kind, only that waits, and what is in it is still compared.
4. **If blocks came or went beside the cursor,** take the block of the same kind that shares most different words with the one at the cursor for the same one. What stands before the two and behind them is compared by itself. If none shares a word, the whole stretch waits.
5. **Then count.** For what is to be shown and for what waits, each by itself: how much more or less often is each word there in *theirs* than in *mine*? A block of text counts whole, also if only a part of it changed. Words are cut by `Intl.Segmenter` with `granularity: 'word'`, and only those with `isWordLike` count, so it works for Japanese, which has no blanks. **If one word became more on one side and less on the other, it went across.** Then compare once more without step 4. If a word still goes across, nothing is shown, and all of it waits until the next answer. That a common word such as "the" is on both sides is no reason: only opposite directions are.
6. Put the changes in from the last to the first, just as they were read (`ReplaceStep`; ProseMirror's `replace` would add what the schema wants, such as a row), in one step that `⌘Z` doesn't know. If something was shown, the answer is now the text that `keep.ts` goes by, also for what still waits. So the others' form stays. If all of it waits, it is still the one before.
- [ ] **Step 1: Write the failing tests:**
```ts
"ten minutes of typing, 200 whole texts by an agent: nothing lost, the cursor never jumps"     // runs in 40 seconds: faster keys, same order
"a change by an agent shows within a second, with who and what, and one press takes it back"
"a change to the piece with the cursor waits until it leaves"  "changes by chance right beside the cursor: no word twice, none gone"  "two windows write in one line, with a blank at its end: both say the same at the end, and the next word asks nothing"  "a Japanese word half typed stays whole"
"both texts lie beside each other; take, both, leave; ⌘Z brings the question back"
"⌘Z takes back my step and never theirs"  "an agent that left out my paragraph is named, and it comes back"
"two windows of mine on one page"  "Nonlinear stops: my words stay, 'Not saved yet', and they go in when it is back"
"somebody reads it: their name shows for ten minutes"
// `pages.test.ts`: the tests in the two tables, each with the real editor's state and a server that can refuse, be late or not answer. Each has to turn red once its rule is taken out.
"the rules by chance"   // 1,000 rounds of 28 steps, seed printed, in the editor and as plain text: types, Enter, pastes, ticks, ⌘Z, goes elsewhere; others write, add and take out; news is heard; a write is done, refused, refused at the door, lost before or after it was done, done already; two windows and a phone, closed at the last and opened anew, also cut off in the middle, or stopped hard
                        // then all comes in: each word of the owner's is there once or lies beside, what others wrote last is there, the window is the page, no question without need, the cursor's block as it was
"as plain text: others write a paragraph of two lines anew while the cursor is in its first: all of it waits, then lies beside"   // `page-together.spec.ts`; the same for a fence
"the same in the window: a paste, a dictated word, a ticked box, Enter and a half-typed Japanese word while a write is under way"   // `page-together.spec.ts`: what the tests above can't see, the field's focus and a word half typed
```
- [ ] **Step 2: Implement, run, commit.** `git commit -m "web: write a page together with agents"`

### Task 9: Web: Docs, the tree, a page's side, versions

**Live implementation (2026-12-30).** `web/src/screens/docs/live.tsx` connects the existing `home.tsx`, `pages.tsx`, `article.tsx`, `about-page.tsx` and `versions.tsx`. Use Docs or Pages in a project. Find a title with ⌘K or search the text with Search. The list folds, begins with “Wiki home” and ends with the files on the project’s issues. Docs has a tab for files and a “Filter”. Versions stand beside each other piece by piece (`crates/core/src/pages/side_by_side.rs`), with who wrote each one. “About this page” names the issues that link here and the issue each reader is working on. The editor can suggest all issues while you type. A page is moved by dragging it, with `⌥↑` and `⌥↓`, or with “Put inside…” in its menu (`pages/place.rs`, `moving.ts`). It never becomes readable to more people by that. An empty page offers four patterns, and “Duplicate” copies a page with those inside it. A project’s pages also show as a map (`map.tsx`). Mockups and “New mockup” come here with stage 8, rooms under “Pages that link here” with stage 5. Named sections such as “Guides” are only in the drawings: no table has them, so the list has “Pages”, “Only me” and “Files”.

*(The guide, 2026-12-29: "How Nonlinear works" stands first in this tree, as a book that can be read and not changed. It comes from the articles that are built into the app, so no table here has it: [the guide](2026-12-29-the-guide.md), Task 8.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 20 adds the outline of a page, and its Task 21 "To tidy up" and the list of what was asked and not found.*

**Files:** Create: `web/src/screens/docs/{Home,Tree,Page,Side,Versions}.tsx`. Modify: `screens/shell/`, the project page. Test: `web/tests/docs.spec.ts`
- [ ] **Step 1: Write the failing tests:** Docs lists everything, by kind, yours, and what needs a check; a page is made, named, moved in the tree by mouse and by keyboard, given an owner and a date; "Checked, good until" is one press, and says how it was checked; "Share…" stands in the page's head (Task 9b); `⌘K` and search find pages and jump to the piece; "Pages that link here"; versions with who wrote what, two side by side, words marked, "Put this one back"; moving a page to the trash says what goes along; a project has its pages under "Docs"; 5,000 pages scroll without a frame over 32 ms.
- [ ] **Step 2: Implement** as drawn. **Commit.** `git commit -m "web: add Docs with its pages"`

### Task 9b: One window "Share…", with the part "Your agents"

**Files:** Create: `web/src/parts/share/{Share,YourAgents,OtherPeople}.tsx`. Modify: `crates/core/src/{search,next,claims,brief_parts,chats}.rs`, the heads of a page, a project and a chat. Test: `crates/core/tests/agents_may.rs`, `web/tests/share.spec.ts`

**Sharing a page with agents** *(the owner, on 2026-12-31: "Do Docs pages have a "share" button for sharing the page with an agent or a team member etc? And are Docs pages converted into .md files in the DB that agents will be able to search as part of the shared brain? And if so, does it strip formatting for maximum token efficiency?")*

Pages and their versions are stored as Markdown in the database. Search and `non pages WORDS` find titles and text. Task 6 covers how much of the page an agent reads. Sharing with people comes in Stage 9f.

- **Page access.** Use `agents_may::may(thing, agent)` for every agent, including the owner’s tick on an imported chat. Agents and people share the choices "Can read", "Can suggest" (including notes and replies) and "Can write", plus "Can't see it". Use Stage 9i, Task 22b for suggestions and the owner's per-page choice of agents who can accept them.
- **Only some…** under "Your agents" uses the shared “For” picker for agents and groups and sets access for each (Task 6). For everyone else, enforce "Can’t see it" everywhere, including search, links and the shared brain. Test: `a_page_for_some_agents_is_nowhere_for_the_others`.
- **Send to…** in the same window takes an agent, chat or room and a line from the owner. Send a link that opens the latest text. If the agent can't see the page, say so and offer to change access. Sending a link never grants access by itself. Test: `send_to_gives_a_link_and_the_newest_text`.

Drawings: `PageShareAgents`, `PageShareAgentsSmall`.

**Begun for pages (2026-12-30).** `web/src/screens/docs/share.tsx` has “Your agents” in the window “Share…”, and in the page itself while only the owner sees it. It writes the page’s own `access`, and asks before every change. Missing: the table `agents_may`, projects, chats, “Can suggest” (9i, Task 22b) and “Other people” (9f, Task 11b), which the page doesn’t show before they work. The part moves to `web/src/parts/share/` with the second thing that has it.

**Waits for:** Tasks 5 and 9; for a chat 12a. Task 16 puts it at folders and files, stage 8's Task 7 at canvases, and 9f's Task 11b fills the second part.

- [ ] **Step 1: Write the failing tests:** in the core `the_nearest_choice_counts` (page, folder, project, and what is first for each kind); `cant_see_it_is_nowhere_for_an_agent` (a page, a canvas, a project with its issues, a chat: no list, search, brief, link's title, log or error, and nothing there is offered or can be claimed; whoever has a claim there is told, and keeps it until it ends); `can_read_it_changes_nothing` (each call that writes: refused in one sentence); `a_chat_is_seen_only_after_a_press` (at first no agent finds it; with "Can read" those that may work in its project can read it, and write nothing); `a_chat_takes_nothing_from_its_project` (the project says "write", and the chat is still found by nobody); `only_the_owner_changes_it`.
- [ ] **Step 2: Write the failing tests for the window:** "Share…" stands in the head of each thing and in `⌘K`, and beside the name stands in words what holds, such as "Agents can read it"; "Your agents" has only the choices that fit the thing (a chat has two), says "As in Garden project" where nothing was chosen (a chat says "Agents can't see it"), and has its sentence "What agents read goes to their company"; more rights come after one question; "Other people" is one quiet line, "Sharing with other people is off", with a way to where it is turned on, and before 9f is built it isn't there; keyboard, VoiceOver, 960 by 640, dark.
- [ ] **Step 3: Implement as drawn, run. Commit.** `git commit -m "core, web: one window for who can see a thing, agents first"`

### Task 10: Export as Markdown, always

**Live implementation (2026-12-30).** `Store::pages_for_export` reads one snapshot. `WindowOp::ExportPages` uses the existing Mac folder picker and `crates/server/src/page_export.rs`. Shared pages export together. Select a private page directly to export it with all its subpages. When there are no shared pages, bulk export explains how to select a private page. Export also works in practice mode. Files contain the saved Markdown as written. Metadata, attached files and rewriting links remain planned.
**Files:** Create: `crates/core/src/pages/export.rs`. Modify: `desk.rs` (choosing a folder), `crates/non/src/pages.rs`. Test: `crates/core/tests/export.rs`
**Interfaces — Produces:** `export(pages: &[PageForExport]) -> Vec<(PathBuf, Vec<u8>)>`, pure; `WindowOp::ExportPages { page: Option<i64> }`: one page with those inside, or all. It always makes a new folder with date and time, and never writes into one that is there.
- [ ] **Step 1: Write the failing tests:** `Name.md` with a folder `Name/` for the pages inside, pictures in `files/`; names with `/`, `:`, only capitals different, an emoji, 300 letters, or the same twice; properties `owner`, `checked until`, and nothing else added; the text itself byte for byte; `[[…]]` as it is, or as plain links if chosen; pages that agents can't see only if asked; a backup that is put back exports the same bytes; a page whose files are missing says which; it works on a copy that can only be looked at.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core: export pages as Markdown"`

### Task 11: Web: the same editor in issues
**Files:** Modify: `screens/issue/`, `screens/new/`, 1b's `parts/` Markdown field; `crates/core/src/edit_issue.rs`. Test: `web/tests/issue-text.spec.ts`, `crates/core/tests/edit_text.rs`
- [ ] **Step 1: Write the failing tests:** description, comments and a project's goal have the slash menu and the bar; `⌘Enter` sends, as before; the owner and an agent change different pieces of a description: both are in, and 1b's page with both texts comes only for a real place; 1b's drafts, checks and history work as they did (its own tests pass unchanged); a description of 5 lines shows no more than it needs.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "web, core: write issues with the page editor"`

### Task 12: Web: issues from the board, and diagrams

**Live implementation (2026-12-30), first half.** A code block named `issues` is a list of open issues that updates by itself. Each line is one part of the filter: `priority: urgent, high`, `status not: Done`, `label: claims`, `view: My view`. The core reads and writes these lines (`crates/core/src/pages/issues.rs`), so there is no `readIssuesBlock` in the page. `live-blocks.ts` and `screens/docs/issues-block.tsx` show it, and `non page … --live` prints the rows. An issue that is snoozed counts as open. Own fields are only reached through a saved view. “Show it” loads one picture from the internet through the server (`far_picture.rs`), until the page is closed. Not built: diagrams, and cards for links to other apps.

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 22 adds a live block of pages, and its Task 23 lets status and owner change in the live list.*

**Files:** Create: `web/src/parts/page/blocks/{issues,diagram,card}.tsx`, `web/diagram/` (a page of its own), `crates/server/src/diagram.rs`. Test: `blocks/issues.test.ts`, `web/tests/page-blocks.spec.ts`
**Interfaces — Produces:** `Store::issues_block` in the core, with 1b's `Filter` and, from stage 4 on, its saved views; `non page … --live` puts the rows under the block.
- [ ] **Step 1: Write the failing tests:** the block shows rows as the list does, the first 50 with a total, "Show N more" and "Show fewer" for the same filter, reachable by keyboard. `non page … --live` gives the continuation for that block, and changes within a second; it is built with menus, not by typing; an unknown line is shown and kept; an agent sees only issues it may see; a link to Loom, YouTube, Descript or Figma is a card, a picture from the internet is a link with "Show it", and as it is at first nothing is asked of the internet; a diagram is drawn in a frame without the key, comes back as a picture, and a broken one shows its text with the reason; a diagram with a script in it runs nothing; Mermaid is loaded only on a page that has one.
- [ ] **Step 2: Implement.** The frame has an address and a policy of its own, as stage 8's `/frame`, but may run our one script. (2026-12-29: it works in both browsers with `sandbox="allow-scripts"`. Mermaid has to be **one plain script**, 2.6 MB, 0.9 MB packed: a frame without an origin of its own can't load a module from our server. The frame's policy needs no inline styles: `script-src 'self'` and nothing else was enough for six kinds. A picture gets its size from the drawing's `viewBox`.) That address is an entry of the one list of what may be framed, `FRAMES` in `pages.rs` (stage 8), which this task makes if it comes first. **Commit.** `git commit -m "web: show issues and diagrams on a page"`

### Task 13: Attack and prove 7a
**Files:** Create: `docs/notes/stage-7-results.md`
- [ ] **Step 1: A fresh agent attacks** a throwaway copy: a page that tries to run something or to order an agent about; a page that agents can't see looked for on every way; two writers and a hard stop, 1,000 times; a full disk while typing.
- [ ] **Step 2:** The set of notes and Task 3's random rounds, 100,000 this time. Lexend at 960 × 640, keyboard alone, VoiceOver.
- [ ] **Step 3 (owner):** Write one page for an hour while a real agent works on it, without a manual. Each stop is a finding. **Step 4:** Back up, put back, compare pages, versions and files. **Commit.** `git commit -m "docs: record what pages proved"`

# 7b: your folders

The first part of Tasks 14–16 only reads. The owner deferred all writes. Agents never get access to files that may hold passwords. The steps below about changing files, drafts, versions and recovery belong to the later part. The existing gallery demonstrates that part with made-up data only.

### Task 14: Server and core: folders, and the way back

**First part (#0).** `docs_folders.rs` in core and server uses the fence in `core/src/code.rs`. Migration `0021_docs_folders.sql` keeps folder choices, identity and access, with writing off. `WindowOp::PickDocsFolder` gives the window a temporary token to use with `AddDocsFolder`. `ChangeDocsFolder` changes access. The Mac confirms wider access. Removing the connection uses `TrashKind::DocsFolder`. Undo and restore leave agent access off. The table has no file contents.

**Later, for writing.**
**Files:** Extend the existing `docs_folders` table in a new migration. Reuse `crates/wire/src/folders.rs`, `crates/core/src/docs_folders.rs` and the fence in `code.rs`. Add the log and recovery before enabling writes. Test: `crates/server/tests/outside.rs`, `crates/core/tests/folders.rs`
**Interfaces — Consumes:** `Store::fence`, `Fenced`, the swap of stage 11's Task 9 and what it does with a file that a program still has open. **Produces:**
```rust
pub enum Agents { No, Read, Write }   pub struct Folder { pub id: i64, pub name: String, pub path: PathBuf, pub write: bool, pub agents: Agents, pub agents_see_passwords: bool, pub project: Option<i64>, pub away: bool }
OwnerOp::{ChangeFolder, RemoveFolder, PutBackOutside { change: i64 }};  WindowOp::AddFolder      // the folder is picked in a window of the Mac, never sent by the page
// outside_changes(id AUTOINCREMENT, folder_id, path, before_sha, after_sha, state 'begun'|'done'|'not done', by, at)
pub struct Outside { /* private */ }                                       // crates/server/src/outside.rs
pub enum Keep { Before, Nothing }                                          // Nothing: only for a file that may hold passwords, and only by the owner
impl Outside { pub fn put(&self, file: &Fenced, expected: &str, bytes: &[u8], keep: Keep) -> Result<Put, NotPut>;     // Put::{Done, Moved { now: Vec<u8> }}
  pub fn rename(&self, file: &Fenced, to: &Fenced) -> Result<(), NotPut>;   pub fn to_trash(&self, file: &Fenced) -> Result<(), NotPut>; }
```
- [ ] **Step 1: Try first, and add it to `stage-7-trial.md`:**

| Question | If it doesn't work |
|---|---|
| A folder in Documents, on the Desktop, in iCloud Drive: when does the Mac ask, in whose name, and what after a start at login without a window? Apple's page on Files & Folders names Desktop, Documents and Downloads and says nothing of iCloud | Ask right when the folder is added; else say where to allow it |
| The swap in iCloud Drive: does the other device get one file, or a doubled one? A file that is only in the cloud | In such a folder: only look |
| The swap with Obsidian open: does it show the new text? Obsidian joins an outside change with what isn't saved yet (its forum, topic 14874), and there are reports of text that got lost that way | Notes that changed outside in the last 10 seconds wait |
| Does the swap keep Finder colors, rights, and the date it was made (`FileTimesExt::set_created`)? | Copy each; what can't be copied is named before the first write |
| Do we need a file beside it? Our own folder is usually on the same disk | A name with a dot in front, which Obsidian doesn't show |

- [ ] **Step 2: Write the failing tests:**
```rust
every_write_outside_can_be_put_back()              // 60 notes, 20 texts, each written five times: each earlier state comes back byte for byte
nothing_is_written_if_it_couldnt_be_kept()         // disk full, no rights on our store, a store whose bytes don't read back
keeping_none_is_only_for_a_password_file()         // refused for any other file, and for an agent; the row in `outside_changes` then has who and when, and no hash
a_hard_stop_at_any_step_leaves_a_whole_file()      // 300 stops; what was begun is named at the next start
somebody_elses_write_in_that_moment_is_kept()      // a stand-in between each two steps
a_file_that_isnt_text_is_never_written()           // by its bytes, not its name
only_what_changed_changes()                        // rights, colors, dates, attributes, line ends
a_new_name_never_lands_on_a_file()                 // also with other capitals, and accents written in two ways
delete_goes_to_the_macs_trash_and_our_copy_stays()
putting_back_a_file_that_moved_on_shows_both()
a_backup_holds_the_way_back()   the_sweep_never_takes_it()
folders_that_cant_be_added_say_why()               // check the destination of a link too
a_folder_only_looked_at_keeps_nothing_and_writes_nothing()
more_rights_for_a_folder_need_the_macs_yes()       // use `Desk::yes` for wider access only
an_agent_gets_only_what_the_switch_says()          // No: the same answer as for a folder that doesn't exist; a password file the same, until its own switch is on
one_place_writes_outside()                         // reads the source of crates/
removing_a_folder_from_nonlinear_touches_no_file() // and it can still be put back
```
- [ ] **Step 3: Implement, run, commit.** Expected: 18 passed. `git commit -m "server: write files outside only with a way back"`

### Task 15: Server: notes that work both ways

**First part (#0).** The window uses `ReadDocsFolder` and `ShowDocsItem`. Agents use `Op::Folders` and `Op::Folder` through `non folders`, `non folder NAME [PATH]` and MCP. Search reads Markdown on demand and returns `folder_note` hits. No page rows or index are created. Visible folders and the open file are checked about once a second. The stored disk and directory numbers must still match.

**Later, for writing.**
**Files:** Create: `crates/server/src/folders/{look,follow}.rs`. Modify: `pages/write.rs`, `jobs.rs`. Test: `crates/server/tests/notes_folder.rs`, in throwaway folders, with real files
**Interfaces — Consumes:** `Outside`, `join`, `keep_spelling`, notify as in `watch.rs`. **Produces:** `pages.folder_id` and `path`: a note is a page whose text is the file's; `write_page` for it ends in `Outside::put`; `Op::Folder { id, path }` lists one folder; `follow(folder: i64) -> Following`.

A change from outside is a write by "outside", and goes through the same rules. What was last seen is the start of the join. If the next write from outside takes something out that was written here less than 10 minutes ago, you are told: "Another program's save removed your lines. Put them back?"
- [ ] **Step 1: Write the failing tests:**
```rust
a_note_changed_outside_shows_within_a_second()   a_note_written_here_is_the_file_a_moment_later()
two_programs_and_us_for_ten_minutes()              // one that saves as Obsidian does, every 2 seconds, one by `rename`, and ours: nothing lost
an_editor_that_writes_a_new_file_each_time()       // and one that empties the file first: a half file is never taken for the text
one_word_changes_one_piece_in_the_file()           // the 60 notes
a_renamed_or_moved_note_stays_the_same_page()      // its owner, check and links; by the file's number on the disk, then by what is in it
a_note_deleted_outside_is_away_and_not_gone()      // it says since when, and can be written again from what was last seen
lines_that_another_program_took_back_are_noticed()
the_disk_is_away_and_back()   the_mac_slept_and_a_hundred_notes_changed()   a_lost_event_brings_a_fresh_look()
fifty_thousand_files_dont_slow_a_claim()           // within 20 ms, as in 1b
links_find_notes_as_obsidian_does()                // by name, by path, with a heading, with another word shown; two of one name: the nearest
dot_folders_are_never_read_or_written()            // with "Hidden files" at "Hide", as at first; checked by times and by a marker word
a_note_in_another_encoding_is_only_shown()
```
- [ ] **Step 2: Implement, run, commit.** Expected: 15 passed. `git commit -m "server: read and write a folder of notes both ways"`

### Task 16: Web: looking through folders, and files as text
**First part (#0).** `web/src/screens/folders/live.tsx` connects the existing tree, listing and settings to Docs. `preview.tsx` shows read-only previews. Test in `web/tests/folders.spec.ts` and `web/tests/real-folders.spec.ts`. Only the Mac chooses a folder. Ask about agent access (No at first), an optional project and hidden files. No permission to write or share password files is offered.

**Later, for writing.**
- [ ] **Step 1: Write the failing tests:** the tree opens folder by folder, by keyboard too, and finds by name; a note opens in the page editor, a code file in CodeMirror with its colors, a picture, PDF, film and sound as in 1b; a file is made, renamed and put in the Mac's trash; `⌘S` saves a text file, a draft survives a hard stop; both texts are shown if both changed the same lines; "Versions" and "What Nonlinear changed here" put back one file, or those that are ticked; "Show in Finder" and "Open in…" (the one menu of 9h's Task 19); a file that may hold passwords is only a name at first, and "Show it anyway" opens it to be read (changed on 2026-12-29, before: "a name and nothing else, with 'Show it once'"); while it is only read, no reply, no index and no table has a word of it, and it is closed again after a restart; "Change it" asks before the first letter can be typed, and says that the old version is kept; after "Keep the old version" it saves like any other text file; after "Keep none" there is no version, no draft and no backup of it, "What Nonlinear changed here" has its name and the time without "Look", and closing it unsaved asks first; the switch for agents stands at the folder as soon as they see it, off, and says what goes to their company; a folder that is away, only looked at or closed to agents says so in one line; 50,000 files.
- [ ] **Step 2: Implement** as drawn. What "Change it" asks, and the switch for agents, aren't drawn yet: draw them first (Task 2), and wait for the owner's yes. `DocsFolderKeys` stays true as it is, because it is about reading. While the switch for agents is on, its last line leaves the agent out. A file in a worktree of an issue opens stage 11b's screen. **Commit.** `git commit -m "web: look through folders and edit files"`

**The walks `folder` and `notes`,** in the form of [stage 2](2026-12-26-stage-2-the-phone.md)'s Task 10b, chapter `Projects`. If that part isn't there yet, the page shows the same steps as one plain list. `Connection` gets `Folder`; `notes` is the same connection with one step more. For a folder of notes Task 15 comes first.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Choose the folder, in the Mac's own window | It can be read | The Mac asks whether Nonlinear may look in there, and somebody said no. The button opens the right page of System Settings |
| 2. Which project it belongs to, or none | The choice | |
| 3. Later only. May Nonlinear write there? "Read only" is set | One file of ours there and back, after a yes | The disk can only be read, or it is a folder in a cloud whose files aren't here. It stays at "only look", and says why |
| 4. May agents see it? "No" is set | The choice, in the Mac's window | |
| 5. Later only. *Notes:* one note is opened, changed by one letter and put back | It is byte for byte as before | Obsidian has it open and saves in between. It is tried again when that program is quiet |

**Taking it away** ends the looking. No file there is touched, and what Nonlinear changed can still be put back.

### Task 17: Tables

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 23 adds the sum, count or average under a column.*

**Files:** Create: `crates/core/src/table.rs`, `web/src/screens/folders/Grid.tsx`. Test: `table_tests.rs`, `web/tests/grid.spec.ts`
**Interfaces — Produces,** pure: `read_table(text: &str) -> Table { separator: u8, heading: bool, rows: Vec<RowAt { from, to, cells }> }`; `change_table(text: &str, changes: &[TableChange]) -> String`, `TableChange::{Cell { row, column, to }, AddRow, TakeRow, MoveRow, AddColumn, TakeColumn}`.
- [ ] **Step 1: Write the failing tests:** a row that nobody changed keeps its bytes, with its quotes and line end; commas, semicolons and tabs are told apart; a line break and quotes inside a cell; rows of different length stay so; a byte-order mark; `=1+1` and `00123` are texts and stay; two people change different rows: joined, the same row: a place; a file that is no table opens as text; in the window: arrows, `Enter`, `Tab`, `Esc`, copy and paste of a block of cells, sorting only what is shown and never the file, undo; 20,000 rows without a frame over 32 ms.
- [ ] **Step 2: Implement** with csv's positions and React Aria's table. A `.csv` on an issue uses the same grid and makes a new version. **Commit.** `git commit -m "core, web: edit tables and leave the rest of the file alone"`

### Task 18: Files on an issue, changed in the app
**Files:** Modify: `crates/core/src/files.rs`, `crates/non/src/{args,commands}.rs`, `web/src/screens/files/`, `NNNN_folders.sql` (a column `attachments.project_id`, for files of a whole project). Test: `crates/core/tests/file_texts.rs`, `web/tests/file-edit.spec.ts`
**Interfaces — Consumes:** `join` for Markdown and tables, `similar`'s join by lines for other texts, the three editors. **Produces:** `Op::AttachText { file: i64, from: Option<String>, start: Option<String>, text: String } -> Wrote`, and `non attach` says by itself which version its session read last (`non file`). `start` is for a Markdown file in the page editor and goes by Task 4's rule: only the owner's window gives it, and an agent's is refused.
- [ ] **Step 1: Write the failing tests:** as in the drawing `Files`: a text, a Markdown file, a table and code on an issue open in their editor; what is typed is kept each second and becomes a version by the rules of Task 4; an agent that adds a version meanwhile is joined, or lies beside; an agent that never read the file adds its version as before, and both are named, so nothing that works today is refused; an agent that sends a `start` is refused; a version that proves something stays the proof, and it says that a newer one is there; a file of a project stands under "For the whole project"; a PDF, a film and a picture are looked at as in 1b; pictures get new versions only by adding a file.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, web: change an issue's files in the app"`

# 7c: a repository's file

### Task 19: Server: from a changed file to a pull request
**Files:** Create: `crates/server/src/repo_file.rs`. Modify: `worktrees/git.rs`, `desk.rs`. Test: `crates/server/tests/repo_file.rs`, in throwaway repositories with a folder as "GitHub", and a stand-in for `gh`
**Interfaces — Consumes:** `clones`, the fence, `join` for Markdown, `similar` for the rest, `Desk::ask`, `code_drafts` (stage 11). **Produces:** `WindowOp::{RepoFile { clone, path }, KeepRepoDraft { … }}`; `OwnerOp::RepoPull { clone: i64, files: Vec<i64>, title: String, text: String, draft: bool } -> RepoPulled { branch, address }`.

**How.** Read the file as it is on the main branch at GitHub (`git fetch`, `git cat-file`). When the owner presses the button: fetch again, and join if the file changed meanwhile. Then `hash-object -w --no-filters` keeps exactly these bytes, once for each file, and from here on everything goes by their numbers: what the question says, the look for passwords and the commit. If an agent changes the file while the question is open, nothing of that goes along. Then `Desk::ask`. If one of the files may hold passwords, that question begins with it: "keys.env may hold passwords. It goes to fred/notes on GitHub, and everybody can see that." Then a list of files of our own (`GIT_INDEX_FILE` in our folder: `read-tree`, `update-index --cacheinfo`, `write-tree`), `commit-tree`, `push --no-verify origin <commit>:refs/heads/<branch>` without force, and `gh pr create --repo --head --base --title --body-file -`. The checked-out files, the index and the branches in the owner's folder stay as they are.
- [ ] **Step 1: Write the failing tests:**
```rust
no_file_index_or_branch_of_the_folder_changes()    // every byte and time but `.git/objects` and what `fetch` writes
what_changes_during_the_question_isnt_in_the_pull_request()    // an agent writes into the file while the question is open
no_program_of_the_repository_runs()                // pre-commit, pre-push, a filter, `core.fsmonitor`, an alias: each would write a file
main_moved_on_and_both_are_in()   the_same_lines_ask_first()
without_the_macs_yes_nothing_leaves()              // the question names repository, files, and "Everybody can see it"
one_that_exists_gets_another_commit()              // while its pull request is open; a branch that moved on is said, never forced
a_refused_push_keeps_the_draft()                   // no rights, a rule for signed commits, no internet: GitHub's words
rights_of_a_script_stay()   a_link_and_a_file_kept_elsewhere_are_refused()   // symbolic links, submodules, Git LFS
a_password_file_asks_the_owner_first()             // decided on 2026-12-29, before: refused. The Mac's question names the file, the repository, and whether everybody can see it; "no" sends nothing and keeps the draft
an_agent_never_gets_a_password_file_into_one()     // refused, also when it may read such files, and when the file is one of several: "Only the owner can send this file"
one_that_starts_programs_is_refused()              // `.github/workflows` asks with its own words
two_files_are_one_pull_request()   nothing_changed_makes_nothing()   the_title_and_text_arrive_exactly()
a_hard_stop_between_push_and_pull_request_is_finished_or_named()
```
- [ ] **Step 2: Implement, run, commit.** Expected: 16 passed. It is tried once whether `commit-tree` signs when the owner's settings ask for it; its page names only its own switch `-S`. `git commit -m "server: turn a changed file into a pull request"`

### Task 20: Web: a repository's file
**Files:** Create: `web/src/screens/folders/ToGitHub.tsx`. Modify: `File.tsx`, `Tree.tsx`. Test: `web/tests/repo-file.spec.ts`
- [ ] **Step 1: Write the failing tests:** the files of an added repository are looked through as they are on the main branch, and it says so; "Edit" makes a draft, and says that nothing has changed yet; several drafts are one list, each with its difference; if an issue's worktree has this file, it offers to go there (11b); title and text are the owner's, with an issue's ID if one is picked; after the yes, the pull request shows with its checks (stage 3); a draft can be given up, after a question, and comes back from the trash; without decision 7's yes, the button makes an issue with the changed text.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "web: change a repository's file by a pull request"`

### Task 21: On the phone (after stage 2)

**This task builds the one way for a big thing from the phone to the Mac,** and photos (9d, Task 19) and files toward a home (9f, Task 9) use it and build none. It goes as mail in pieces of 512 KB, each a frame of its own with the next number. The online copy isn't changed for it: its box takes 6 MB that wait, so at most 5 MB of one thing lie there, and the next pieces go once the Mac has taken the first. The Mac names what it has in `send_again`. What is as small as a page it holds in its memory; what is bigger it puts together on its disk, in the folder for files that were sent, where half a thing is cleared like every file that nobody attached (`sent.rs`). Each kind of thing has its own largest size, and one that is too big is said before anything is sent. Test: `a_big_thing_arrives_once` (6 MB over a connection that breaks 20 times, with a stop of the Mac in between), `half_a_thing_never_becomes_anything`, `the_online_copy_is_byte_for_byte_the_one_of_stage_2`.

**Files:** Modify: `crates/wire/src/phone.rs`, `phone_copy.rs`, `phone_mail.rs`, `crates/server/src/phone/{order,post}.rs`, `web/src/phone/outbox.ts`. Create: `web/src/phone/Page.tsx`. Test: `crates/core/tests/phone_pages.rs`, `crates/server/tests/phone.rs`, `web/tests/phone-page.spec.ts`
**Interfaces — Produces:** `PhoneOp::{WritePage(WritePage), CheckPage { … }}`; `Want::Page(i64)`; `MailAnswer::{Page { at, sha, beside }, WhichStart }`; `folders.on_phone`, 0 at first.

**How a page is written on the phone.** Task 8's rules hold, with the Mac's answer, which can come a week later. "Saved in the outbox" is no answer. The outbox keeps the three things of Task 8 for each page, so ten minutes of typing are one piece of mail and not 600. A write stays as it is once a send was tried, and what is typed after that waits for its answer. It goes out five seconds after the last letter, and at once if the page or the app is left.
- **To look costs no mail.** The Mac's steps bring the page into the phone's copy: its text, its `at`, and `cuts` for it and for the last text that the phone sent. All this comes once, and not in `MailAnswer`, which goes along with each step until the phone has confirmed it. `heard` is the `at` of the copy. Where rule 1 would send a write with nothing new, the phone shows its copy: only if the text is `start` and no write is under way. So it also works without internet, and on a phone that may only read.
- **No copy is ever shown that is older than the last answer** (`MailAnswer::Page.at`). If `sha` is that of `sent`, the phone writes its own text into an older copy, with that `at`. If not, and the text isn't there, because a whole came in place of the step, the answer isn't shown (rule 4), and the phone asks with `Want::Page`.
- **Which start.** A write names the hash. If something still waited at the cursor, only the phone has that text, and it goes along as `start`. The Mac keeps the texts that a phone can name (`page_reads.device_id`): the newest that it gave to it, and the last that it took from it, with the start that this one had. If it doesn't have the one that is named, it answers `WhichStart` and has changed nothing. Then the newest text goes as a new write: a new request number, the next mail number, and the text of `start` itself.
- **Mail that waits for a yes** (stage 2: older than 30 days) counts as refused for the phone: `start` stays. A newer write of that page from that phone takes its place in the inbox. If the yes was said before the newer one came, and that one still names the older start, the Mac begins from the text that the accepted mail had sent, never from the joined page: else what others wrote would count as taken out by the owner. A page with another `born` is refused, as after a backup in Task 8.
- **Long pages** go by that way (`piece: [2, 5]`, each with its own number). The whole message counts, as JSON, with the text, its `start` and all around them, and each frame needs 304 bytes for itself. A page's own largest size is measured with real escapes in Step 1, and is to be no less than what was measured before for 2,456,384 bytes: an ordinary page of about 1.1 MB, a page of code with tabs of 0.87 MB, one of nothing but quotes and line ends of 0.58. `start` counts also if only the hash goes first, because `WhichStart` can come. If it doesn't fit, the write is never begun: "This page is too long to be changed on the phone. Make this change on your Mac." The words stay and can be copied. If the page is too long as it is, it opens only to be read.
- **The Mac holds the pieces of a page in its memory.** In every exchange it names the ones that it has in `send_again`, because the phone sends them again until the mail is confirmed. Once the last is there and the write is done, it names the mail as taken. The carrier gives each phone one turn after the other, so without that two phones with long mail would keep the last piece from each other for ever. After a stop the phone sends all of them once more, as it does with every piece that isn't confirmed. An hour of typing in a page of 1 MB costs about 1,500 to 3,000 of the 100,000 rows a day, and what comes down on top (reckoned, not measured).
- [ ] **Step 1: Write the failing tests:** names go out with the whole, texts only when opened; a page written without internet for a week joins as if it had been written then; after a year it is asked which start, a new request with the next number goes out, and the page joins just so (on both sides); the first write is refused while a second waits: the first paragraph is still there; a yes on the Mac before and after a newer write brings nothing twice, and what an agent wrote before the yes stays; an answer whose step was replaced by a whole: nothing older is shown, and the text is asked for; the text was taken as it was, and an older copy is there: it is never shown; no answer has `cuts` in it; 600 changes without internet are one piece of mail; a step from before the mail doesn't touch what is written on the phone; without internet, and on a phone that may only read, what waited shows when the cursor leaves, and no mail is made; a page of 1 MB goes and comes, with a stop after its second piece, and while a second phone sends one as long; a message of just as many bytes as fit goes, and one with a byte more says so, keeps its words and makes no mail; the same piece changed on both by the owner: both are shown, and it says which is from the phone; notes of a folder only if that folder is on; a repository's file is shown and has no "Edit"; nothing outside can be written from the phone except notes in a folder that is on; the editor fits 375 pixels, with the menu above the keyboard.
- [ ] **Step 2: Implement.** By hand on the owner's phone: typing, selecting, dictation, VoiceOver. **Commit.** `git commit -m "core, web: read and write pages on the phone"`

### Task 22: Notes on a page (after stage 8's Task 3 and stage 11's Task 3)
**Files:** Modify: `notes.rs`, `crates/wire/src/pages.rs`, `screens/docs/Side.tsx`, `crates/non/src/notes.rs`. Test: `crates/core/tests/page_notes.rs`, `web/tests/page-notes.spec.ts`
**Interfaces — Produces:** `PinnedTo::Page { page: i64, quote: Quote, seen: Option<Quote>, version: u32 }`, found again by `find_lines` after each version.
- [ ] **Step 1: Write the failing tests:** some words are chosen, `N` writes a note; the page's owner, or a chosen agent, hears of it at its next action, and `non wait` ends; the answer names the version that did it; a note stays with its words, a guess has a question mark, a lost one shows its old words; no note is ever in the Markdown.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, web, non: write notes on a page"`

### Task 23: Attack and prove 7b and 7c
- [ ] **Step 1: A fresh agent attacks,** in throwaway folders and repositories: links that lead out and are swapped in between; a folder that becomes a link; a note that asks an agent to write elsewhere; hooks, filters and settings of a repository; a stolen window key: what could it write, read and push? It may write a file in a folder with "Nonlinear may write here", which is kept and put back. It may not push, because the Mac asks. And the marker word of stage 11's Task 7, in a password file that was only read and in one that was changed with "Keep none": it is in no reply, table, log, brief or backup.
- [ ] **Step 2: A copy of a real vault,** made by the owner. A day with Obsidian open on it. After that, every file differs only where somebody changed it, and "What Nonlinear changed here" brings back the first state, compared by hash.
- [ ] **Step 3 (owner):** Add the real folder, first only to look. Then write. Then change a README on GitHub from here. Each stop is a finding.
- [ ] **Step 4:** Set the rows in `docs/linear-parity.md`. **Commit.** `git commit -m "docs: record what folders and repository files proved"`

## Read once against the design, 2026-12-26
| The design asks for | Where |
|---|---|
| Editing text, Markdown, tables and code, with versions and restore | 7, 14, 16, 17, 18; versions in 4 and 14 |
| Folders the owner adds can be browsed | 14, 16 |
| A repository's file makes a branch and a pull request; view-only on the phone | 19, 20, 21 |
| Two-way with a folder of Markdown notes, Obsidian too | 15 |
| Blocks, slash menu, nesting, links to issues, owner, "checked until" | 5, 7, 9 |
| Agents read and write pages as Markdown | 6 |
| Two at once with nothing lost | 1, 3, 4, 8 |
| Pages always export as Markdown | 10 |
| Trial "pages convert to Markdown and back without losing anything" (2.14) | begun on 2026-12-26, finished in 1. Not needed any more in the sense meant there: the text is the page |
| Parity: rich text editor in full, private drafts, callouts, editing with an agent with each author shown, embeds | 7, 5, 7, 8, 12 (embeds only as cards, decision 6) |

**Three places differ from the design,** and need its text changed after the owner's word: the editor (2.3 and 2.14 name BlockNote), a repository's file without a worktree (2.1, 6 asks for one for each piece of work: here no file on the disk changes, so there is nothing to keep apart), and embeds as cards. The design's "Which code editor" (2.15) is answered by stage 11: CodeMirror.

## What this plan leaves for later
**Pages of a team, and a page for the team itself:** 9f, Task 11 draws them, and they can be built right after this stage. **Sharing a folder of notes** (after 9f, Task 7b): a note then counts as a page. It is a choice at the folder, "Not shared" at first, with "What they change is changed in the files on your Mac." Asking an agent from the slash menu, and rooms on a page (5, 6a). A canvas as a block (8). Sharing a page with somebody outside, templates and pages that change by themselves (9b, 9d). Databases with columns of one's own, as Notion has: when somebody misses them; own fields (4) and live issues may be enough. Bringing in an export from Notion, formulas, Excel files. Several people in one page at the same moment, with cursors: stage 9g, Task 3. There a live text (Yjs) stands beside the Markdown while they are in it.
