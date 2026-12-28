# Finding things: by words, by meaning, and by a map. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent, and the owner, finds the page, the document, the decision or the place in the code that answers a question, also when it uses other words than the question. Agents find their way through the pages and the code with a map, and read only what they need.

**Architecture:** Three ways that work without each other. *Words:* the search that is there (SQLite's FTS5). *Meaning:* each text is cut into passages, a small model on this Mac turns each passage into a row of numbers, and passages with similar numbers mean similar things. Both lists are joined by place. *The map:* made by code and never by a model, from the tree and the links of the pages, and from what each file of code makes and uses. A small program of its own, `finder`, does what is heavy or reads strangers' files. It has no key, no address and no way to the internet, and gets only the bytes that the server hands it. What it makes lies in a file of its own that can be made anew at any time.

**Tech Stack:** As in 1b and 7. For the numbers: Apple's NaturalLanguage framework (`objc2-natural-language`), or an engine of the owner's from stage 12. For code: `tree-sitter` with `tree-sitter-tags`, and the languages' own packages.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.5, 2.8, 2.9 and 2.13, and what the owner asked for on 2026-12-27: "some sort of RAG or something so that agents can intelligently view documents and code that's saved in Nonlinear or in a folder you're working in, and can better navigate and understand any pages". It builds on 1b (search, briefs), [stage 7](2026-12-26-stage-7-files-and-docs.md) (Tasks 3 to 6, 14 and 15), [stage 11](2026-12-26-stage-11-the-workbench.md) (Tasks 3, 4 and 13), [9e](2026-12-26-stage-9e-connections.md) (Task 2, who may see what) and [stage 12](2026-12-26-stage-12-chats.md) (engines on this Mac).

**In plain words, for the owner:** today a search finds only the words that you type. "How do we handle refunds" misses a page called "Giving money back". After this, both are found. Each hit opens the very paragraph, and says who wrote it and when it was last checked. When an agent takes an issue, the pages that fit it are named in its briefing already. If nothing fits, it is told so. Agents also get a map: all pages in their order, with one line about each, and for code what is in which file and who uses it. All of it runs on your Mac and costs nothing, unless you choose otherwise, and all of it can be turned off with one switch.

## The words

| Word on the screen | Its sentence, behind the little "i" |
|---|---|
| **By meaning** | "Also finds what says the same in other words." |
| **The map** | "What there is and how it hangs together, in one look." |

"RAG", "embedding" and "vector" stand only in this plan and in the code.

# The short design

## What you get

| | What it does | Comes |
|---|---|---|
| **A1. Issues, comments, decisions and attached texts, by words and by meaning** | One search for you and for agents | after 1b's Task 20 |
| **A2. Pages and folders of notes** | The same for pages, at the paragraph. The map of the pages. The pages that fit, in the briefing | with 7a's Tasks 4 to 6, folders with 7b |
| **B1. The map of the code, and its words** | What each file makes, who uses it, who works in it right now, and which issues name it. And for agents a quick search for any words in the code | the map after 11a, the words after 11b's Task 13 |
| **B2. Code by meaning** | A switch at each folder or repository, for when nobody knows what the thing is called | after B1 |

**It works when:**
1. With 60 questions whose answers are known, words and meaning together have the right passage among the first five clearly more often than words alone. Task 1 sets the bar before it measures. If it isn't reached, meaning isn't built, and the rest stays.
2. A name, a number or an error's text is found as surely as today. Meaning never pushes an exact hit off the first place.
3. A page that an agent may not see changes nothing for it: not the hits, not their order, not a count, not "nothing fits".
4. A changed page is found by its new words at once and by its new meaning within a minute, on a Mac that isn't busy.
5. The numbers can be thrown away at any time. Search goes on by words, and nothing of the owner's is lost.
6. A claim, a save and the window are as quick as without it, also while 5,000 pages are read for the first time.

## What the trials of others say

| Read on 2026-12-27 | What it says | What follows |
|---|---|---|
| Anthropic, "Contextual Retrieval" (`anthropic.com/news/contextual-retrieval`) | Words and meaning together, with a few words about where a passage comes from put before it, missed the right passage in 2.9 of 100 cases in place of 5.7. A second sorting brought it to 1.9. They let a model write those few words | Both together. The few words are ours for free: the page's name and the headings above. A second sorting waits until Task 1 shows a need |
| The same page | Under about 200,000 tokens (500 pages) the whole library can go into the prompt | For one question, yes. An agent pays for it at every start. So: the map first, then only what is needed |
| "Embeddings vs. Grep" (`arxiv.org/abs/2611.20455`), by a summary; the paper itself wasn't read | At finding the right file of code, word search and meaning came out about equal | For code the map and words come first, and meaning is a switch |
| Aider, "Repository map" (`aider.chat/docs/repomap.html`) | A map of the names that each file makes. The files that others use most come first, until a set size is full. 1,000 tokens at first | The same idea, and ours also knows who works where |

We found no trial that shows that meaning search makes agents *finish* more work. So this plan promises only that they find more, and Task 1 measures that.

## How a search goes

1. **What may this one see?** That is asked first, and everything after it looks only there. Today every agent sees every issue, and `Store::search` doesn't know who asks. So the plan takes `Ctx`, `Reach` and `seen` from 9e's Task 2, builds that task first if it isn't there, and adds the rules for pages and folders of stage 7.
2. **By words:** SQLite finds them as today. **The order is worked out anew from what this one may see.** FTS5's own order (`bm25`) counts how rare a word is in *all* rows, also in those that are filtered out. Tried on 2026-12-27 with SQLite 3 on this Mac: two hidden rows turned the order of two visible ones around. So the numbers that go into the order (how many texts, how many have the word, how long they are) come only from the texts that the asker may see. The server counts them for each question. They are stored nowhere, and `finder` has no part in it.
3. **By meaning:** the question becomes numbers, and they are compared with those of every passage that this one may see. 50,000 passages of 256 numbers are 13 MB with one byte for each number, 51 MB with four. Either way all of them can be looked at each time, and nothing cleverer is needed.
4. **Exact ones first.** A hit that has the asked name, ID or whole phrase stands above all others.
5. **The rest is joined by place, not by points:** a passage gets `1 / (60 + its place)` from each list that it is in, and the sum decides. That is the usual way ("reciprocal rank fusion"), and it needs no weights.
6. **Too weak is no hit.** Under the bar that Task 1 finds for the model, a passage isn't shown. If nothing is left: "Nothing fits. Closest by words: …" or "Nothing fits."
7. **Each hit says** what it is, its name and heading, the passage, who wrote it, whether it is from outside, whether it is checked ("Due since 3 March"), and why it is there: "the same words", "means nearly the same", or both. And it knows its exact place, also when a heading or a paragraph is there twice.

**A passage** is what stands under one heading, cut at paragraphs, about 300 words at most. It is cut with the pieces of stage 7's Task 3, never by a second rule. What a page's name and headings say goes before it, for the numbers only.

## The map

**Of the pages.** `non map` prints the tree: number, name, one line, state, and how many pages point there. The one line is the page's first sentence. No model writes it. If the whole tree is bigger than the size that is set (6 KB at first), the upper levels come first, each with "14 more inside", and `non map "Claims"` goes on from there. The owner sees the same as a screen in Docs.

**Of the code.** `non code map` prints files with what they make, those first that others use most. `non code find NAME` says where something is made and where it is used, also in files that are only in this worktree. Beside a file stands what nobody but Nonlinear knows: who works in it right now, and which issues and decisions name it. Each reader gets only the names and issues that it may see.

**It runs nothing of the project.** A language server (stage 11, Task 19) knows more, and runs the project's own code for it, so it needs a press. tree-sitter only reads. Where a language server is on, `code find` asks that one first.

**Always fresh, and cheap:** each file is read once for each content, by git's own hash of it. So ten worktrees of one repository cost little more than one, and a change is one file. Which file has which content is kept for each worktree by itself, because names, switches and unsaved work differ.

**The words of the code.** Stage 11's Task 13 searches all files for the owner. `non code search "…"` is the same search with the same fence, for agents. It finds what no map has: a setting, a comment, a language that nobody knows.

## Open choices

| Choice | Ways, and what each costs | Pick |
|---|---|---|
| **Who makes the numbers** | **Apple's own model** (`NLContextualEmbedding`): comes with the Mac, which fetches it from Apple once if it isn't there. Gives numbers for each word, which have to be averaged; Apple's page says nothing about how good that is for finding. **An engine of yours** (stage 12), with a model that you put there, such as EmbeddingGemma 2: 270 million parameters for text, 304 to 378 MB at Ollama, over 100 languages, code too, Apache 2.0. **A package that brings a model** (`fastembed`): ONNX Runtime and a download by Nonlinear, which stage 12 rules out. **An engine on another computer of yours, or a service by your own key:** each text goes there, and the service costs | Task 1 measures the first two. If Apple's is good enough, that one, because nothing has to be set up. Else an engine of yours on this Mac, with a guided way. The other two are choices that come later, each after the plan that it needs (stage 12's Task 5d; API keys, part A) |
| **Where the numbers lie** | **sqlite-vec:** made for it, but its own page says "pre-v1, so expect breaking changes", and in Rust it is hooked in with `unsafe`. **A plain table, and every row compared:** about 20 lines, quick enough at our size | The plain table, in a file of its own. Task 1 measures it with 200,000 passages. If that takes over 50 ms, this choice is made again |
| **What reads code** | **tree-sitter:** no start of anything, many languages, says what is made and used by name only. **ctags:** a program that has to be there. **Only language servers:** exact, and only after a press | tree-sitter |
| **A model that writes a line about each page** | Better lines, and it uses your plan for each change | No. The first sentence |

# The attacks first

| Way | What somebody could do | What stops it | What stays possible |
|---|---|---|---|
| **A text made to be found** | An issue by a stranger, stuffed with everything that agents ask, stands on top of each search | It is outside text, marked and quoted in the hit itself. Of one author from outside at most two hits stand in one answer; the rest is named: "9 more from the same author" | It is found when it fits. It stays information |
| **Looking around a lock** | An agent asks questions until "nothing fits", the order or the time tells it that a hidden page exists | The list of what it may see comes first, and nothing of the others goes into any number, also not into how rare a word is. A test compares answers with and without hidden pages, byte for byte, with pages made to turn the order around | How long the Mac takes when it is busy |
| **Reading the numbers back** | Somebody who has the file guesses the text from them | The numbers count as the text: the same rights on the file, never in a log, a backup, an export or on the phone. Emptying the trash has a line for them in its list of unfinished work: the numbers go, SQLite's free pages and log are cleared as for our own texts, and an answer of `finder` that comes late is thrown away | Whoever can read your files can read the texts anyway |
| **A file that breaks the reader** | A file of code that makes the parser hang or crash, or worse | `finder` is a program of its own, shut in: no key, no internet, no file of its own to open, 2 seconds for each text, 1 GB of memory. The server opens each file through stage 11's fence and hands over its bytes. **If shutting it in doesn't work on this Mac, that part stays off, says why, and words go on.** It is started again after a crash, and the file is named as "not read" | That one file is found by words only |
| **Another model under the same name** | The numbers no longer fit together, and wrong things are found | The model's name, version and size stand beside the numbers. If one changes, everything is made anew, and search goes by words meanwhile | |
| **An engine at another address** | Your texts go to a computer that you didn't mean | Only engines from stage 12's list, and at first only those that it calls `RunsWhere::ThisMac`. "May run elsewhere" counts as elsewhere and needs a press: "Your texts then go to that computer" | You chose it |
| **A folder that keeps nothing** | A folder that is "only looked at" (stage 7) leaves its words in our files all the same | It gets no passages and no numbers. It is found by name, and by words as its files are read in that moment. A folder that is closed, taken off or set to "only look" loses its numbers at once | |

# What can be set

The first choice is in bold. Rights and money are in sight, the rest is folded under "More options" of the page "Finding".

| Setting | Choices | What can go wrong | Task |
|---|---|---|---|
| **Finding** | **On** / Only by words, as before. Then no map, no page that is named because it fits, no numbers, no `non code`, and `finder` never starts | | 4 |
| Find by meaning | **On, once you pressed "Get it ready"** / off | "The Mac fetches a small model from Apple once." Only if it isn't there | 4, 7 |
| Who works out the meaning | **What the Mac brings,** or what Task 1 finds better / an engine of mine on this Mac. Later: on another computer of mine / a service, with my key | At those two: "Each text goes there." At the service: "And it costs." | 4 |
| When | **Whenever the Mac isn't busy** / only on power / only when I press | "Until then new texts are found by words only." | 4 |
| Memory for it | **1 GB** / a size of mine / as much as it takes | "Builds and models share it." | 4 |
| How long a question waits for its meaning | **0.3 seconds** / a time of mine / as long as it takes | | 4 |
| The map of the pages | **On** / off | | 6 |
| Pages in a briefing | **Up to 5** / a number of mine / all that fit / only linked ones / none | "Each one costs a little with every start." | 6 |
| What of them | **Name, heading and why** / the passage, too | The same | 6 |
| Hits for an agent | **8** / a number of mine / all | The same | 6 |
| Hits by one author from outside | **2, and how many more there are** / a number of mine / all | "Somebody can then fill an answer with their own words." | 5 |
| Size of a map | **6 KB** / a size of mine / all of it | "Each one costs a little." | 6, 9 |
| A folder that I added | goes by "May agents see it?" of stage 7. A switch of its own: **found by me, too** / not at all | | 5 |
| The map of a repository | **On** / off | | 9 |
| Files that are slow to read | **Left out after 2 seconds, and named** / a time of mine / never left out | | 9 |
| Lines about the code in a briefing | **10** / a number of mine / all / none | "Each one costs a little with every start." | 10 |
| Code by meaning | **Off** / on, for each folder or repository | "The first time can take a while." | 11 |

Each row goes into the table of stage 13, and the chapter `Finding` into its list `Chapter`, with Task 7. Agents that see none of a folder find nothing of it, whatever stands here.

# What only the owner can decide

1. **The drawings** (Task 2). Each screen is built only after your yes.
2. **An engine and a model of your own,** if Task 1 says that Apple's isn't good enough. Nonlinear downloads no model (stage 12). *I recommend: a guided way with the two steps, once.* *If you say nothing: by words, and the map.*

At first nothing here costs anything or opens a way to the internet, except the Mac's own fetch from Apple. The two later choices do, and say so where they are pressed.

# Global Constraints

Those of 1b, 7, 11 and 12, and:
- **No limit of our own stops the owner** (design 2.1, rule 12). Every number can be set, also to "all", and one switch turns everything off that is new here.
- **Words always work.** No model, a broken `finder`, or a full disk: search answers by words, and says "By words only" with the reason.
- **Nobody waits for a model.** A save, a claim and a call of an agent never wait until numbers are made. A question waits at most 300 ms for its own numbers, then the answer goes out by words and says so.
- **`crates/finder` is the only new place for `unsafe`,** in one file, `mac_words.rs`. The workspace forbids it, and the app has rules of its own for its three files. `finder` gets the same: lints of its own in its `Cargo.toml`, a test that reads its source, and a line in `AGENTS.md`, all in the pull request that makes it. The app's test stays as it is.
- **What it makes is never the truth:** `finding.db` in the data folder, rights 0600, left out of backups, exports, the phone and every carrier. It has no event, like the readings in the design's 2.5. It stands in the list of `remains.rs`, or a data folder that lost its database would look like a new one.
- **`exit 2` stays with words.** `non create` stops for a likely duplicate as today. Duplicates by meaning come later, with 9a.
- **Chats keep stage 12's rules.** Their search stays apart and goes by words. Old conversations that the owner brought into a project are found there as that plan says.
- **Text on a page is somebody's words.** A hit is quoted, with who wrote it. What came from outside is marked.
- **No name of a company or model in the screens' code.** They come from the list of engines.
- Versions read on 2026-12-27: `objc2-natural-language` 0.3.2, `tree-sitter` and `tree-sitter-tags` 0.26.13. Task 1 pins them, with their licenses, and each language's package.

# Review Focus

1. **A question in other words, another language, or with a typing error.** The right page is among the first five. Pinned in Tasks 1 and 5.
2. **A private page, a folder closed to agents, a chat, something in the trash.** Nowhere, and it changes nothing in the order of what is there. Pinned in Tasks 5, 6, 9 and 8.
3. **5,000 pages at the first start, while three agents claim and save.** Nobody waits. Pinned in Tasks 4 and 8.
4. **A page that was right a year ago.** The hit says that nobody has checked it since. Pinned in Tasks 5 and 6.
5. **A repository with 50,000 files, generated code, and a file that hangs the parser.** The map is there within the time of Task 1, and names what it left out. Pinned in Tasks 9 and 12.

# File Structure

```
crates/finder/            a program of its own: main.rs talk.rs (lines of JSON in and out) mac_words.rs tags.rs
crates/core/src/find/     passages.rs (pure) join.rs (pure) meaning.rs map.rs code_map.rs;  search.rs grows
crates/server/src/find/   work.rs (what is new, when to work) finder.rs (starts and watches it) engine.rs (an engine of stage 12)
crates/wire/src/find.rs   crates/non/src/find.rs, mcp.rs grows
web/src/screens/finding/  Finding.tsx (settings);  screens/search/ and screens/docs/Map.tsx
docs/notes/               finding-trial.md finding-results.md
```

# What can run side by side

```
A   1 trial ─ 3 passages, joined ─ 4 finder and its work ─ 5 one search ─┬─ 6 non, MCP, briefs ─┬─ 8 attack, prove A
    2 drawings ──────────────────────────────────────────────────────────┴─ 7 screens ──────────┘
B   (after 4)  9 the map of the code ─ 10 non, MCP, ⌘K ─ 11 code by meaning ─ 12 prove B
```

**What each part waits for.** Whatever isn't merged yet is left out of the task and comes as a small pull request of its own, by whoever is second. Each part works without the others.

| Part | Waits for |
|---|---|
| 1, 2, 3 | a free builder. 3 also needs the pieces of 7a's Task 3, and builds them first if they aren't there |
| 5 with issues, comments, decisions and attached texts | 1b's Task 20, and 9e's Task 2, which is built first if it isn't there |
| 4 with Apple's model | 1 · with an engine of the owner's: stage 12's Tasks 2 and 5 |
| 5 and 6 with pages, 7's map | 7a's Tasks 4 to 6 · with folders: 7b's Tasks 14 and 15 |
| 9 | Task 4, which makes `crates/finder` and `finding.db`, or only that half of it if meaning isn't built; and 11a · `code search` in 10: 11b's Task 13 · opening a line in the editor: 11b · "exact" by a language server: 11d's Task 19 |

| Shared place | Who else | How |
|---|---|---|
| `search.rs`, `reach.rs`, `brief_parts.rs`, `emptying.rs`, `remains.rs` | 1b, 7, 9e, 11, 12 | One at a time |
| `wire/src/{call,views}.rs`, `migrations/` | all | The new shapes go in first, in a small pull request of their own |
| `pages/pieces.rs` | 7 | Used, not changed |
| `mcp.rs`, `help.txt` | all | One at a time |

# Part A: words and meaning, and the map of the pages

### Task 1: The trial. Is it better at all?

**Files:** Create: `docs/notes/finding-trial.md`. The code stays in the scratch folder.

- [ ] **Step 1: Make the library and the questions.** The library: this project's own public docs, cut as above, and 300 made-up pages of a small shop, in English, with 40 in German and 20 in Japanese. 60 questions with their right passages, written before anything is measured, and 20 more only for finding the bar for "too weak", so that nothing is set by the questions that it is judged with. The 60: 20 with the page's words, 20 in other words, 10 in another language than the page, 10 that nothing answers. 30 more about the code of this repository: 15 with a name, 15 without.
- [ ] **Step 2: Write down first what counts:** a question is right if one of its passages is among the first five; by words and meaning together, at least 10 more of the 60 are right among the first five than by words alone; none of the 20 with the page's words gets worse; at least 8 of the 10 without an answer say "Nothing fits". **Code has a bar of its own:** by meaning at least 5 more of the 15 without a name are right than by words and the map.
- [ ] **Step 3: Measure,** each by itself and joined: words; Apple's model; EmbeddingGemma 2 (text) with 256 and with 768 numbers, in an engine that is on this Mac already, or after the owner's yes to load it. Also: the map alone, by a script that takes the three pages whose lines have the most words of the question.
- [ ] **Step 4: Measure what it costs:** time for 5,000 pages, memory, warmth of the Mac by `powermetrics` if it can be read without a password, size of the file with one and with four bytes for each number, and whether one byte finds less; time for one question when the model is warm and when it has to be started; 200,000 passages compared in a plain table; tags for a repository of 50,000 files; claims and saves with and without all this going on.
- [ ] **Step 5: Try the parts:** a crash of `finder` in the middle, Apple's model on a Mac where it isn't there yet, Apple's model and tree-sitter with everything shut but reading their input (`sandbox-exec`, as for the engines of stage 12): if one of them can't live there, that one isn't built. tree-sitter's tags for Rust, TypeScript, Python, Go, Swift and Java: which bring `queries/tags.scm`, with which license, and what do they miss? The Mac's PDFKit for the text of a PDF.
- [ ] **Step 6: Write what came out, pick, commit.** If the bar isn't reached: take meaning out of this plan, keep words, the map and Part B, and of Task 4 what Part B needs: `finder`, shut in, and its file. Task 11 goes by the bar for code alone: if that isn't reached, Task 11 isn't built either. `git commit -m "docs: try finding by meaning before building it"`

### Task 2: Drawings

- [ ] **Step 1: Draw,** in Fleece light and dark, large and small window: the search with hits by words and by meaning, why each is there, "Nothing fits", and "By words only"; the map of the pages; a briefing with pages in it; the page "Finding" before and after "Get it ready", with "More options" open, while it works and when something is wrong; the switch at a folder and at a repository; `⌘K` with a name from the code; the map of the code beside the Code tab.
- [ ] **Step 2 (owner): yes or changes.** Nothing is built before.

### Task 3: Core: passages, and two lists made one

**Files:** Create: `crates/core/src/find/{mod,passages,order,join}.rs`. Test: `crates/core/tests/find_passages.rs`

**Interfaces — Consumes:** the pieces of stage 7's Task 3 (`pages/pieces.rs`). **Produces:**
```rust
pub enum Kind { Issue, Comment, Decision, File, Page, Note, Code }
pub struct Ref { pub kind: Kind, pub id: i64, pub version: i64, pub from: u32, pub to: u32 }   // the exact place, in that version. Two equal paragraphs are two
pub struct Passage { pub at: Ref, pub heading: Vec<String>, pub text: String, pub print: [u8; 32] }   // of exactly what the model gets: `for_numbers`, so with the name and the headings. It only says "the same", never which one
pub fn passages(kind: Kind, id: i64, version: i64, name: &str, text: &str) -> Vec<Passage>;
pub fn for_numbers(name: &str, passage: &Passage) -> String;
pub fn by_words(asked: &[String], seen: &[Counted]) -> Vec<Ref>;         // Counted { at, length, times: Vec<u32> }: only what the asker may see
pub fn join(exact: &[Ref], words: &[Ref], meaning: &[(Ref, f32)], bar: f32) -> Vec<Found>;   // Found { at: Ref, why: Why }, enum Why { Words, Meaning, Both }
```

- [ ] **Step 1: Write the failing tests:**
```rust
a_passage_ends_at_a_heading()                    // and never inside a table's row or a piece of code
a_paragraph_stays_whole_up_to_300_words()        // a longer one is cut between sentences; one sentence of 1,000 words between words
all_passages_together_are_the_text()             // 1,000 random texts, and stage 7's 60 notes
one_changed_word_changes_one_passage()           // by `print`; the others keep theirs
another_name_or_heading_changes_what_stands_below_it()   // by `print`: the same words mean something else under another heading
two_equal_paragraphs_are_two_places()   a_place_of_an_old_version_says_so()
the_order_by_words_knows_only_what_was_given()   // rows that turn FTS5's own order around are put in and left out: the same answer
exact_ones_stand_first_whatever_meaning_says()
places_are_joined_as_the_formula_says()          // first in one list (1/61) stands above 63rd in both (2/123), and below 2nd in both (2/62)
below_the_bar_is_no_hit()    two_equal_ones_keep_their_order()    // the same question, the same answer
```
- [ ] **Step 2: Run them (they fail), implement, run, commit.** Expected: 12 passed. `git commit -m "core: cut texts into passages and join two lists of hits"`

### Task 4: `finder`, and when it works

**`finding.db` knows nothing about who may see what.** That is asked anew for each question, so a page that becomes private is gone from the next answer, though its numbers are still there. Its places are swapped as a whole with each new version of a text, in one change, and numbers that no place names any more go in the same change. So only the newest version of a text is in there, and `version` says which. **What comes late is thrown away:** each batch carries the number of its round. Switching off, "Make it all anew", another model and emptying begin a new round, and an answer of an old one is not kept. **The file has one number for its form and no numbered steps like the main database:** if the number isn't the one that this version of Nonlinear knows, the file is made anew, since nothing in it is the truth. **Two passages share their numbers only if name, headings and words are the same, and nobody can tell:** a new passage is found by meaning only after its turn, also when its numbers are there already. Else an agent could write a guess on a page of its own, and see by the time it takes whether a hidden page says the same.

**Files:** Create: `crates/finder/`, `crates/server/src/find/{work,finder,engine}.rs`, `crates/core/src/find/meaning.rs`. Modify: `emptying.rs`, `remains.rs`, `AGENTS.md`, `scripts/` for the release, the list of licenses. Test: `crates/server/tests/{finder,left}.rs`, `crates/core/tests/meaning.rs`, `crates/finder/tests/rules.rs`

**Interfaces — Produces:** `finding.db` with `models(id, name, version, size, bytes, made_at)`, `numbers(print, model, numbers BLOB, PRIMARY KEY(print, model))` and `places(kind, id, version, from_byte, to_byte, print, PRIMARY KEY(kind, id, from_byte))`; then
```rust
pub enum Asked { Question, Passage }
pub struct Numbers(pub Vec<i8>);                  // or f32, if Task 1 shows that one byte finds less. `models.bytes` says which
pub enum NoNumbers { NotReady, Busy, Broken(String), Elsewhere }
pub trait Meaning { fn numbers(&self, texts: &[String], what: Asked) -> Result<Vec<Numbers>, NoNumbers>; }   // Apple's, and one for an engine
pub struct Work { pub print: [u8; 32], pub text: String }
Store::finding_to_do(&self, at_most: usize) -> Result<Vec<Work>, CoreError>;
OwnerOp::{GetReady, MakeAnew};                    // the settings go through stage 13's table
```

- [ ] **Step 1: Write the failing tests,** with a small false model that gives fixed numbers:
```rust
a_new_text_is_found_by_words_at_once_and_by_meaning_within_a_minute()   // on a Mac with nothing else to do
only_changed_passages_are_worked_on()            // one word in a page of 200 passages: one; another name of the page: all 200, found by words until then and never by the old numbers
nobody_waits_for_it()                            // 5,000 pages to do: claims and saves take at most a tenth longer than without, measured in turns
it_rests_while_the_mac_is_busy()   and_on_battery_if_so_set()
a_question_goes_by_words_when_its_time_is_up()   // 0.3 seconds at first, and the answer says "By words only"
finder_that_dies_hangs_or_lies_is_started_again()   // wrong count, wrong length, not a number: nothing of it is kept
finder_reaches_nothing()                         // no address, no file, no key in its environment; seen from inside of it
if_it_cant_be_shut_in_it_stays_off()             // and words go on, with the reason
another_model_makes_everything_anew()            // and never compares numbers of two models
emptied_is_gone_here_too()                       // a marker's numbers and place: not in the file, its log or its free pages. A hard stop at each step, two emptyings at once, and an answer of `finder` that comes after it
the_same_text_somewhere_else_keeps_its_numbers() // two pages of one name with one paragraph, one is emptied
a_passage_taken_out_in_a_new_version_is_no_hit() // and its numbers go, if nobody else has them. One that only moved is there once
shared_numbers_dont_show_by_the_time_they_take() // a guess on a page of one's own, with and without a hidden page that says it
an_answer_of_an_old_round_is_not_kept()          // switched off, made anew, or another model while a batch is out
finding_db_can_be_thrown_away()                  // while it runs, too
another_form_of_the_file_is_made_anew()          // older and newer; search goes on by words meanwhile
finding_db_alone_never_starts_an_empty_nonlinear()   // in `left.rs`, with a real server
it_is_in_no_backup_no_export_and_no_log()
nothing_is_fetched_before_get_it_ready()         // and "Get it ready" says where from and how much
only_an_engine_on_this_mac_is_offered()          // `RunsWhere::MaybeElsewhere` isn't one
switched_off_nothing_of_it_runs()                // no `finder`, no new numbers, and search answers as before this plan
```
- [ ] **Step 2: Run them, implement, run.** Expected: 22 passed. `finder` runs with the lowest priority, takes 32 passages at a time and ends after 2 quiet minutes.
- [ ] **Step 3 (real Mac): once with Apple's model** and this project's docs. Commit. `git commit -m "finder, server: work out what texts mean, on this Mac"`

### Task 5: One search

**Files:** Create: `crates/core/src/find/search.rs`, `crates/wire/src/find.rs`. Modify: `crates/core/src/{search,brief_facts}.rs`, `crates/server/src/call.rs`, a numbered file in `migrations/`. Test: `crates/core/tests/find.rs`, `crates/server/tests/find_old.rs`

**Interfaces — Consumes:** `Ctx`, `Reach` and `seen` of 9e's Task 2. **Produces:** a new `Op::Find { words, limit, how: How }` with `enum How { Best, Words }`, answered with `Finds { hits: Vec<FindHit>, by_words_only: Option<String>, closest: Option<FindHit>, more_from: Vec<(String, u32)> }`; `FindHit { hit: Hit, at: Ref, heading: Vec<String>, why: Why, checked: Option<Checked> }` (`Checked` from 7a's Task 5; nothing until that is in). **`Op::Search` stays as it is,** with its bare list, for an older `non`.

**A place for each kind in the index.** Today a row's number is `id * 3 + kind`, and whatever isn't an issue or a comment counts as a fact. So new kinds get an index of their own, `search_texts(kind, id, name, body)`, and the old one stays. A query asks both.

- [ ] **Step 1: Write the failing tests:**
```rust
refunds_finds_giving_money_back()   an_id_a_name_and_a_whole_phrase_stand_first()
hidden_texts_change_nothing()                    // private, closed folder, other team, trash: with rows made to turn FTS5's order around, search and the briefing's decisions are the same byte for byte
a_text_hidden_after_it_was_read_is_gone_at_once()   // made private, moved to another team, its folder closed: from hits, order, counts and "nothing fits", by words and by meaning. Back again, it is found again
a_reader_that_nobody_knows_sees_the_least()      // a call of `non mcp` without an agent
a_hit_opens_the_very_paragraph()                 // with two equal headings and two equal paragraphs; changed since: "This was changed since"
an_old_page_says_so_in_its_hit()                 // never checked, due, changed since. With 7a
outside_text_is_marked_and_two_of_one_author_at_most()   // the rest is counted and can be asked for
nothing_fits_is_said()                           // and names the closest by words, if there is one
an_attached_text_is_found_with_its_issue()       // .md, .txt, .csv; a PDF if Task 1 found a way
one_number_in_every_kind_is_never_mixed_up()     // issue 7, comment 7, fact 7, file 7, page 7: edited, trashed, put back, emptied
a_folder_only_looked_at_leaves_nothing()         // and is found by its files' names and words all the same. Closed later: gone at once. With 7b
an_older_non_still_searches()                    // a real one of the last release against the new server, and the other way round
ten_searches_a_second_with_50000_passages()      // each within 100 ms, not counting the wait for the question's own numbers
```
- [ ] **Step 2: Run them, implement, run, commit.** Expected: 14 passed. `git commit -m "core: search by words and by meaning, within what one may see"`

### Task 6: `non`, MCP, and the briefing

**Files:** Create: `crates/non/src/find.rs`, `crates/core/src/find/map.rs`. Modify: `args.rs`, `mcp.rs`, `help.txt`, `show.rs`, `brief_parts.rs`, `docs/guide/for-agents.md`. Test: `crates/non/tests/find.rs`, `crates/core/tests/map.rs`

Commands: `non search "…" [--words] [--limit 20]`; `non map [NAME] [--all]`. As MCP tools: `search` grows, `map` is new. The guide gets three sentences: look at the map first, search in your own words, open what fits.
```
3 fit "how do we give money back":
1. Page 31 "Refunds", under "After 14 days". Means nearly the same. Checked, good until 2027-01-23. By the owner:
   > After 14 days we give shop credit, and only the owner can …
```
**The briefing has one part for pages,** the one that 7a's Task 5 makes: up to 5 at first, those that are linked with the issue first, then those that fit, none twice, with heading and why. It is shortened like every other part, and `non brief ID --part pages` gives all of it.

- [ ] **Step 1: Write the failing tests:** the form above, for each kind of hit; the map in order, with one line, state and how many point there; over the size that is set: the upper levels, and how many more; a page without a sentence says "(no text yet)"; a hidden page is missing from the map, its parent's count and "point there"; the briefing as above, and no word about pages if nothing is linked and nothing fits; the settings for number, passage and size do what they say, also "all" and "none"; text from outside is marked in the map too; both tools say the same as the commands; with "Finding" off, `non map` says that it is off and where to turn it on.
- [ ] **Step 2: Run them, implement, run, commit.** `git commit -m "non: find by meaning, read the map, and brief with the pages that fit"`

### Task 7: The screens

**Files:** Create: `web/src/screens/finding/Finding.tsx`, `web/src/screens/docs/Map.tsx`. Modify: the search and `⌘K` of 1b, stage 13's table (`SETTINGS`, `Chapter::Finding`), `stories/`. Test: `web/tests/finding.spec.ts`

- [ ] **Step 1: Write the failing tests:** as drawn: why a hit is there, "Nothing fits", "By words only" with its reason; a press opens the paragraph and marks it; "Get it ready" says what will be fetched and from where, shows how far it is, and can be stopped; every row of "What can be set", with its sentence only where the table has one, and explanations of words only behind the little "i"; "Make it all anew"; the one switch; the map by keyboard and with VoiceOver; the smallest window.
- [ ] **Step 2: Implement, commit.** `git commit -m "web: show what was found and why, and the map of the pages"`

### Task 8: Attack it and prove Part A

- [ ] **Step 1: The attack,** by a fresh agent with the table above and none of the builders' talk: find out about a hidden page by hits, order, counts, times and errors; get a stuffed text to the top; make `finder` reach a file or an address; find a word or a number of an emptied text in the data folder; use `finder` to open a file that the fence keeps shut.
- [ ] **Step 2: Measure once more** with the 60 questions, in the finished app. The numbers go beside those of Task 1.
- [ ] **Step 3: A long day:** 5,000 pages, three agents, a sleep, a full disk, a hard stop every 5 minutes. No claim that takes a tenth longer than on a day without it, no wrong hit, no number left of what was emptied.
- [ ] **Step 4: Write `docs/notes/finding-results.md`, commit.** `git commit -m "docs: record what finding by meaning brings"`

# Part B: the code

### Task 9: The map of the code

**Files:** Create: `crates/finder/src/tags.rs`, `crates/core/src/find/code_map.rs`. Modify: `finding.db`, `emptying.rs`. Test: `crates/finder/tests/tags.rs`, `crates/server/tests/code_map.rs`

**Interfaces — Consumes:** stage 11's fence (Task 3) and watcher (Task 4), `touches` of an issue, the live claims. **Produces:** the tables `made(content, reader, name, kind, line, said)` and `used(content, reader, name, line)`, by git's hash of the content and by who read it (the language, with the version of its package and of our own list of what counts), and `at(folder, path, content, PRIMARY KEY(folder, path))` for each worktree; then
```rust
pub struct Made { pub name: String, pub kind: String, pub line: u32, pub said: String }     // `said`: the line that makes it, as somebody's words
pub struct FileLine { pub path: String, pub makes: Vec<Made>, pub used_by: u32, pub now: Vec<WhoNow>, pub issues: Vec<String>, pub decisions: Vec<i64> }
pub struct WhoNow { pub name: String, pub issue: String }                                    // small on purpose: `AgentWork` is for the owner's eyes only
CodeMap::of(ctx: &Ctx, folder: i64, size: Size, near: &[String]) -> Result<Vec<FileLine>, CoreError>;
```
`issues` are those whose `touches` name the file. Which issue really changed a file isn't known today; it comes from stage 3's pull requests once those say their files.

- [ ] **Step 1: Write the failing tests:**
```rust
each_language_names_what_a_file_makes_and_uses()   // small files written for this, one for each language of Task 1
one_content_is_read_once_for_ten_worktrees()       a_changed_file_is_there_within_a_second()
a_slow_look_never_overwrites_a_newer_one()       // the file is looked at once more before its place is written: another content by now, and nothing is kept
another_reader_reads_everything_anew()           // a new version of a language's package, or of our list
two_worktrees_keep_their_own_names_and_unsaved_work()   // one renames a file, one has a file that git doesn't know yet
files_that_others_use_come_first()                 // and those near the issue's files before them
who_works_in_a_file_stands_beside_it()             // for an agent only names and issues that it may see, and nothing else about them
generated_ignored_and_password_files_are_left_out_and_counted()   // by stage 11's own rules
a_file_that_hangs_the_parser_is_named_and_left_out()   // after the time that is set; the others are read
fifty_thousand_files_as_quickly_as_in_task_1()     // at most a fifth slower than was measured there
a_language_nobody_knows_is_named_and_found_by_words()
nothing_of_the_project_runs()                      // a repository whose every setting would start a program
a_text_in_the_code_is_somebodys_words()            // names and comments are quoted in the map
```
- [ ] **Step 2: Run them, implement, run, commit.** Expected: 14 passed. `git commit -m "finder: know what each file of code makes and uses"`

### Task 10: `non code`, MCP, and `⌘K`

- [ ] **Step 1: Write the failing tests:** `non code map [PATH] [--all]`, `non code find NAME`, `non code search "…" [--in PATH]`, all as MCP tools, with the size of the map as set; `find` names where it is made first, then where it is used, by file and line; two things of one name are both there; with a language server on, its answer comes first and is called "exact"; `code search` finds any text, also in a language that nobody knows, a settings file and a file that git doesn't know yet, by stage 11's `CodeFind` and its fence, with "Code by meaning" off; with "Finding" off all three say so and answer nothing, while the owner's own search over files (stage 11) goes on; an agent gets only the repositories of its project, by all three; the briefing of an issue that names files says what they make and who uses them, in at most 10 lines or as set; `⌘K` finds a name from the code and opens its line in stage 11's editor; the map beside the Code tab, by keyboard.
- [ ] **Step 2: Implement, commit.** `git commit -m "non, web: find your way in the code"`

### Task 11: Code by meaning, as a switch

- [ ] **Step 1: Write the failing tests:** off at first, and nothing of the code is worked on then; on for one worktree or folder and off for another with the same content, each finds only what it should; a passage is one function or one type with its name and file before it; generated, ignored and password files never; a question without a name finds the function, with why; `code find` with words that are no name uses it, and says so; off again: its numbers are gone; ten worktrees cost little more than one.
- [ ] **Step 2: Implement, measure with Task 1's 30 questions, commit.** If it brings less than in the trial, the switch says so in its sentence. `git commit -m "finder: find code by meaning, where the owner wants it"`

### Task 12: Prove Part B

- [ ] **Step 1: The attack:** a hostile repository (names with line breaks, 1 MB lines, links out of the folder, files made to crash the parser), and a map that tries to give orders.
- [ ] **Step 2: Measure** with 50,000 files and ten worktrees: time, memory, the file's size.
- [ ] **Step 3: Write it into `docs/notes/finding-results.md`, commit.** It says plainly what wasn't tried: whether agents *finish* more with this. `git commit -m "docs: record what the map of the code brings"`

# What this plan leaves for later

Whether agents finish more with the map than without: ten small issues, each done twice, which uses the owner's plan and so needs a yes. An engine on another computer, or a service by one's own key, for the meaning. Issues that mean the same as a new one (9a). The owner's own chats by meaning. A line about a page that somebody writes by hand in place of its first sentence. A second sorting by a model. Pictures and sound by meaning (EmbeddingGemma 2 can do both). Bringing pages over from other services. Agents in the cloud (stage 10) search through their own list of actions. The phone searches its own copy by words; when the Mac can be reached, it gets the Mac's answer (stage 2's list of calls grows by this one). What others share with you is found on your Mac, by your own numbers; nobody gets yours (9f). "Ask the whole code a question" stays with the orchestrator (6a), which then has these tools.
