# Finding things: by words, by meaning, and by a map. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent, and the owner, finds the page, the document, the decision or the place in the code that answers a question, also when it uses other words than the question. Agents find their way through the pages and the code with a map, and read only what they need.

**Architecture:** Three ways that work without each other. *Words:* the search that is there (SQLite's FTS5). *Meaning:* each text is cut into passages, a model reached through an engine on this Mac turns each passage into a row of numbers, and passages with similar numbers mean similar things. Both lists are joined by place. *The map:* made by code and never by a model, from the tree and the links of the pages, and from what each file of code makes and uses. A separate program, `finder`, reads code or asks the model's program for numbers. These are separate runs, each shut in with just what it needs. The server keeps the numbers and the map of the code in a file of its own that can be made anew at any time.

**Tech Stack:** As in 1b and 7. SQLite's FTS5 and EmbeddingGemma 2 through a local connection, 768 numbers per passage, one byte each. For code, `tree-sitter` with `tree-sitter-tags` and the languages' own packages.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.1, 2.5, 2.8, 2.9 and 2.13, and what the owner asked for on 2026-12-27: "some sort of RAG or something so that agents can intelligently view documents and code that's saved in Nonlinear or in a folder you're working in, and can better navigate and understand any pages". It builds on 1b (search, briefs), [stage 7](2026-12-26-stage-7-files-and-docs.md) (Tasks 3 to 6, 14 and 15), [stage 11](2026-12-26-stage-11-the-workbench.md) (Tasks 3, 4 and 13), [9e](2026-12-26-stage-9e-connections.md) (Task 2, who may see what) and [stage 12](2026-12-26-stage-12-chats.md) (engines on this Mac).

**In plain words, for the owner:** today a search finds only the words that you type. "How do we handle refunds" misses a page called "Giving money back". With meaning on, it can find that page too. Each hit opens the very paragraph, and says who wrote it and when it was last checked. When an agent takes an issue, the pages that fit it are named in its briefing already. If nothing fits, it is told so. Agents also get a map: all pages in their order, with one line about each, and for code what is in which file and who uses it. One switch turns it all off. An engine we start works on your Mac without internet access or a fee. If you choose an engine that is already running, it answers on this Mac. Nonlinear can't see whether it asks somebody else.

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
1. On the [trial questions](../../notes/finding-trial/what-counts.md), the right passage stands among the first five at least 10 more times out of 50 with meaning than by words alone. Keep every right answer that used the page's words. For at least 8 of the 10 questions without an answer, say "Nothing fits". Test against both ways of finding words.
2. A name, a number or an error's text is found as surely as today. Meaning never pushes an exact hit off the first place.
3. A page that an agent may not see changes nothing for it: not the hits, not their order, not a count, not "nothing fits".
4. A changed page is found by its new words at once and by its new meaning within a minute, on a Mac that isn't busy.
5. The numbers can be thrown away at any time. Search goes on by words, and nothing of the owner's is lost.
6. A claim, a save and the window are as quick as without it, also while 5,000 pages are read for the first time.

## What the trials of others say

| Read on 2026-12-27 | What it says | What follows |
|---|---|---|
| Anthropic, "Contextual Retrieval" (`anthropic.com/news/contextual-retrieval`) | Words and meaning together, with a few words about where a passage comes from put before it, missed the right passage in 2.9 of 100 cases in place of 5.7. A second sorting brought it to 1.9. They let a model write those few words | Both together. The few words are ours for free: the page's name and the headings above. A second sorting can wait |
| The same page | Under about 200,000 tokens (500 pages) the whole library can go into the prompt | For one question, yes. An agent pays for it at every start. So: the map first, then only what is needed |
| "Embeddings vs. Grep" (`arxiv.org/abs/2611.20455`), by a summary; the paper itself wasn't read | At finding the right file of code, word search and meaning came out about equal | For code the map and words come first, and meaning is a switch |
| Aider, "Repository map" (`aider.chat/docs/repomap.html`) | A map of the names that each file makes. The files that others use most come first, until a set size is full. 1,000 tokens at first | The same idea, and ours also knows who works where |

We found no trial that shows that meaning search makes agents *finish* more work. So this plan promises only that they find more, as measured in [Task 1](../../notes/finding-trial.md).

## How a search goes

1. **What may this one see?** That is asked first, and everything after it looks only there. Today every agent sees every issue, and `Store::search` doesn't know who asks. So the plan takes `Ctx`, `Reach` and `seen` from 9e's Task 2, builds that task first if it isn't there, and adds the rules for pages and folders of stage 7.
2. **By words.** Keep every hit by all the words (`all_typed`). Also look for any word (`any_of`). A partial match counts if the words found carry at least 0.69 of the question's weight, or the share the owner sets. While a passage waits for meaning, count it by words. When its meaning is ready, keep a partial match below the joined hits as "Some of the words" if it misses the meaning list. It is still a hit.
3. **Count only what this one may see.** A word weighs more the rarer it is. Divide the sum of the weights of the words found by the sum for all the words asked for. Use the same rarity as in the order by words (BM25). FTS5 counts even hidden rows. On 2026-12-27 two such rows turned two visible ones around. So count texts, lengths and how many have each word anew for this question, over visible texts only. Keep none of those counts.
4. **By meaning.** Compare the question with every visible passage already prepared, by the cosine of their rows of numbers. Keep one list across languages. Use each finished passage at once. For passages still waiting use the words-only rule. If the question itself has no numbers in time, use that rule throughout and say why.
5. **Exact ones first.** A hit that has the asked name, ID or whole phrase stands above all others. Then join the first 50 from each list by place. Each gives `1 / (60 + place)`, counting from 1. The sum decides, then place by words, then place in the library. Keep the rest of the word hits in order below, including the marked partial matches. Count each passage once, then take the requested page of hits.
6. **Too weak is no hit.** A hit by meaning alone needs a likeness of about 0.696330 (Task 4). That limit never takes away a hit by words, even on the last page of results. With no hits say "Nothing fits." A near miss may stand apart as "Closest by words". It never counts as a hit.
7. **Each hit says** what it is, its name and heading, the passage, who wrote it, whether it is from outside, whether it is checked ("Due since 3 March"), and why it is there: "the same words", "Some of the words", "means nearly the same", or both. And it knows its exact place, also when a heading or a paragraph is there twice.

For an agent, search returns matching passages of about 300 words from pages it can see, never whole pages. Respect "Only some…" in Share (Stage 7, Task 9b).

**A passage** is what stands under one heading, cut at paragraphs, about 300 words at most. Use the pieces of stage 7's Task 3. Its place is the same however many pieces the model needs. The page's name and headings go before each piece. Task 4 checks what changes if the model reads the whole passage at once.

## The map

**Of the pages.** `non map` prints the tree: number, name, one line, state, and how many pages point there. The one line is the page's first sentence. No model writes it. If the whole tree is bigger than the size that is set (6 KB at first), the upper levels come first, each with "14 more inside", and `non map "Claims"` goes on from there. The owner sees the same as a screen in Docs.

**Of the code.** `non code map` prints files with what they make, those first that others use most. `non code find NAME` says where something is made and where it is used, also in files that are only in this worktree. Beside a file stands what nobody but Nonlinear knows: who works in it right now, and which issues and decisions name it. Each reader gets only the names and issues that it may see.

**It runs nothing of the project.** A language server (stage 11, Task 19) knows more, and runs the project's own code for it, so it needs a press. tree-sitter only reads. Where a language server is on, `code find` asks that one first.

**Always fresh, and cheap:** each file is read once for each content, by git's own hash of it. So ten worktrees of one repository cost little more than one, and a change is one file. Which file has which content is kept for each worktree by itself, because names, switches and unsaved work differ.

**The words of the code.** Stage 11's Task 13 searches all files for the owner. `non code search "…"` is the same search with the same fence, for agents. It finds what no map has: a setting, a comment, a language that nobody knows.

## What the trial settled

| Choice | What we learned | Pick |
|---|---|---|
| **Who makes the numbers** | [The trial](../../notes/finding-trial.md) found 38 of 50 with 256 numbers and 40 with 768, each joined with today's words. Rounding changed no top-five verdict on pages or on the latest code cut | EmbeddingGemma 2, 768 signed bytes per passage. "Get it ready" fetches it and llama.cpp's server once (decided on 2026-12-28); an engine already on this Mac stays under "More options" |
| **Where the numbers lie** | Comparing 200,000 rows and picking 50 took 43 to 47 ms with one byte each, 157 to 218 ms with four | A plain table in a file of its own. Measure again in Task 4 against 50 ms |
| **What reads code** | **tree-sitter:** no start of anything, many languages, says what is made and used by name only. **ctags:** a program that has to be there. **Only language servers:** exact, and only after a press | tree-sitter |
| **A model that writes a line about each page** | Better lines, and it uses your plan for each change | No. The first sentence |

# The attacks first

| Way | What somebody could do | What stops it | What stays possible |
|---|---|---|---|
| **A text made to be found** | An issue by a stranger, stuffed with everything that agents ask, stands on top of each search | It is outside text, marked and quoted in the hit itself. Of one author from outside at most two hits stand in one answer; the rest is named: "9 more from the same author" | It is found when it fits. It stays information |
| **Looking around a lock** | An agent asks questions until "nothing fits", the order or the time tells it that a hidden page exists | The list of what it may see comes first, and nothing of the others goes into any number, also not into how rare a word is. A test compares answers with and without hidden pages, byte for byte, with pages made to turn the order around | How long the Mac takes when it is busy |
| **Reading the numbers back** | Somebody who has the file guesses the text from them | The numbers count as the text: the same rights on the file, never in a log, a backup, an export or on the phone. Emptying the trash has a line for them in its list of unfinished work: the numbers go, SQLite's free pages and log are cleared as for our own texts, and an answer of `finder` that comes late is thrown away | Whoever can read your files can read the texts anyway |
| **A file that breaks the reader** | Code makes the parser hang or crash, or worse | The server opens the file through stage 11's fence. This run of `finder` gets only bytes, no key, file to open or address to reach. At first 2 seconds per file and 1 GB. Start it again after a crash and name the file as "not read" | Words still work |
| **A false download** | Another program or model arrives, or one is changed on disk | Check both against the fingerprints in Nonlinear before use. Never start either on a mismatch | Search goes on by words |
| **Somebody else at the port** | A web page or another user finds the port | Check who listens as in stage 12's Task 5c. For a model we start, require a fresh key for numbers and shut it in separately from the reader. Test from a second program | The port and health check are public. The key gives no guarantee against programs running under the same account |
| **Another model under the same name** | The numbers no longer fit together, and wrong things are found | The model's name, version and size stand beside the numbers. If one changes, everything is made anew, and search goes by words meanwhile | |
| **An engine somebody else started** | It passes texts on | Check the chosen listener for each connection as in stage 12. Nonlinear follows no redirect and uses no proxy. Show the warning below before the owner chooses | `RunsWhere` tells the page what to say. Even `ThisMac` says nothing about where the engine sends texts |
| **A folder that keeps nothing** | A folder that is "only looked at" (stage 7) leaves its words in our files all the same | It gets no passages and no numbers. It is found by name, and by words as its files are read in that moment. A folder that is closed, taken off or set to "only look" loses its numbers at once | |

# What can be set

The first choice is in bold. Rights and money are in sight, the rest is folded under "More options" of the page "Finding".

| Setting | Choices | What can go wrong | Task |
|---|---|---|---|
| **Finding** | **On** / Only by words. Then no map, no page that is named because it fits, no numbers, no `non code`, and `finder` never starts | | 4 |
| Find by meaning | **Off until set up**, then on / off | "Until then, search goes by words." | 4, 7 |
| Who works out the meaning | **"Get it ready"** first (fetches llama.cpp's server and EmbeddingGemma 2 once) / an engine that answers on this Mac, under "More options" | Show what will be fetched or which program gets the texts, in sight | 4 |
| How much of the question has to match for a partial word hit | **0.69 of its weight** / a share of mine / any match | "A smaller share can bring more wrong answers." | 3 |
| How close by meaning | **The trial's limit** / a limit of mine / all | The same | 3, 4 |
| How the lists are joined | **First 50 of each, add 60 to each place** / numbers of mine / all hits | | 3 |
| Words in a passage | **About 300** / a number of mine | "Changing this makes the numbers anew." | 3, 4 |
| How much at once, and when to stop | **32 passages, 2 quiet minutes** / numbers of mine / keep running | | 4 |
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

Task 7 puts each row into the table of stage 13, under its chapter `Finding`. Agents that see none of a folder find nothing of it, whatever stands here.

# What only the owner can decide

1. **The drawings** (Task 2). Each screen is built only after your yes.
2. ~~How does EmbeddingGemma 2 get here?~~ **Answered on 2026-12-28:** yes to (a), one press ("Get it ready"). Nonlinear fetches two things once, after showing the size, source and license of each: [llama.cpp's server](https://github.com/ggml-org/llama.cpp/releases) (MIT, show the size of the chosen build) and [`embeddinggemma-2-Q8_0.gguf`](https://huggingface.co/ggml-org/embeddinggemma-2-GGUF/blob/main/embeddinggemma-2-Q8_0.gguf) from `huggingface.co/ggml-org` (310 MB, Apache 2.0). Nonlinear carries both fingerprints (sha256) and checks each. Both files stay in the data folder and go with one press. This is the one exception to [stage 12](2026-12-26-stage-12-chats.md)'s rule that Nonlinear downloads no chat model.
   - **(b) An engine that answers on this Mac** stays under "More options": guide the owner through choosing [Ollama](https://ollama.com/), [LM Studio](https://lmstudio.ai/) or [llama.cpp](https://github.com/ggml-org/llama.cpp), adding the model there and trying it, without downloading either file. Show the engine, the model and what stage 12 knows of where it runs. For one somebody else started, say "It answers on this Mac. Nonlinear can't see whether it asks somebody else."

   The makers' pages above, the [server's license](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE) and its [key options](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) were checked on 2026-12-28.

# Global Constraints

Those of 1b, 7, 11 and 12, and:
- **No limit of our own stops the owner** (design 2.1, rule 12). Every number we choose is a first setting. Each can be changed, also to "all" where that fits, and one switch turns everything off that is new here.
- **Words always work.** No model, a broken `finder`, or a full disk: search answers by words, and says "By words only" with the reason.
- **Nobody waits for a model.** A save, a claim, the window and a call of an agent never wait for the library. A question waits at most 300 ms at first for its own numbers, then the answer goes out by words and says so.
- **Shut each program we start in separately.** If that fails, leave that part off and say why. Never try again with fewer rules. A model we start can answer on its one port and make no connection of its own. For an engine already running, show the warning in (b) before sending any text. Never use `RunsWhere` as permission or as a reason to refuse the owner's choice.
- **What it makes is never the truth:** `finding.db` in the data folder, rights 0600, left out of backups, exports, the phone and every carrier. It has no event, like the readings in the design's 2.5. It stands in `ONCE_THERE_IS_ONE` in `remains.rs`, along with `models/`, or a data folder that lost its database would look like a new one.
- **`exit 2` stays with words.** `non create` stops for a likely duplicate as today. Duplicates by meaning come later, with 9a.
- **Chats keep stage 12's rules.** Their search stays apart and goes by words. Agents may search or read imported chats and use them in the shared brain only if the owner has ticked that chat for its project (12/9b).
- **Text on a page is somebody's words.** A hit is quoted, with who wrote it. What came from outside is marked.
- **No name of a company or model in the screens' code.** They come from the list of engines or the two files named in (a).
- The [trial](../../notes/finding-trial.md#tree-sitter) used `tree-sitter` and `tree-sitter-tags` 0.26.13. Task 9 pins the versions with their licenses, also for Rust, TypeScript, Python, Go, Swift and Java.

# Review Focus

1. **A question in other words, another language, or with a typing error.** The right page is among the first five. Task 1 measured the first two. Try typing errors in Task 5.
2. **A page that agents can't see, a folder closed to them, a chat, something in the trash.** Nowhere, and it changes nothing in the order of what is there. Pinned in Tasks 5, 6, 9 and 8.
3. **5,000 pages at the first start, while three agents claim and save.** Nobody waits. Pinned in Tasks 4 and 8.
4. **A page that was right a year ago.** The hit says that nobody has checked it since. Pinned in Tasks 5 and 6.
5. **A repository with 50,000 files, generated code, and a file that hangs the parser.** The map is there within the time of Task 1, and names what it left out. Pinned in Tasks 9 and 12.

# File Structure

```
crates/finder/            a program of its own: main.rs talk.rs (lines of JSON in and out) engine.rs (asks for numbers) tags.rs
crates/core/src/find/     passages.rs (pure) order.rs (pure) join.rs (pure) meaning.rs map.rs code_map.rs;  search.rs grows
crates/server/src/find/   work.rs (what is new, when to work) finder.rs (starts and watches it) engine.rs (an engine of stage 12)
crates/wire/src/find.rs   crates/non/src/find.rs, mcp.rs grows
web/src/screens/finding/  Finding.tsx (settings);  screens/search/ and screens/docs/Map.tsx
docs/notes/               finding-trial.md finding-results.md
```

# What can run side by side

```
A   1 done  ─ 3 passages, joined ─ 4 finder and its work ─ 5 one search ─┬─ 6 non, MCP, briefs ─┬─ 8 attack, prove A
    2 drawings ──────────────────────────────────────────────────────────┴─ 7 screens ──────────┘
B   (after 4)  9 the map of the code ─ 10 non, MCP, ⌘K ─ 11 code by meaning ─ 12 prove B
```

**What each part waits for.** Whatever isn't merged yet is left out of the task and comes as a small pull request of its own, by whoever is second. Each part works without the others.

| Part | Waits for |
|---|---|
| 2, 3 | Task 1 is done. 3 also needs the pieces of 7a's Task 3, and builds them first if they aren't there |
| 5 with issues, comments, decisions and attached texts | 1b's Task 20, and 9e's Task 2, which is built first if it isn't there |
| 4 | 3, and stage 12's Tasks 2, 5, 5b and 5c for starting and checking engines |
| 5 and 6 with pages, 7's map | 7a's Tasks 4 to 6 · with folders: 7b's Tasks 14 and 15 |
| 9 | Task 4, which makes `crates/finder` and `finding.db`; and 11a · `code search` in 10: 11b's Task 13 · opening a line in the editor: 11b · "exact" by a language server: 11d's Task 19 |

| Shared place | Who else | How |
|---|---|---|
| `search.rs`, `reach.rs`, `brief_parts.rs`, `emptying.rs`, `remains.rs` | 1b, 7, 9e, 11, 12 | One at a time |
| `wire/src/{call,views}.rs`, `migrations/` | all | The new shapes go in first, in a small pull request of their own |
| `pages/pieces.rs` | 7 | Used, not changed |
| `mcp.rs`, `help.txt` | all | One at a time |

# Part A: words and meaning, and the map of the pages

### Task 1: The trial

- [x] **Step 1:** Make the library and the questions.
- [x] **Step 2:** Write down [what counts](../../notes/finding-trial/what-counts.md) first.
- [x] **Step 3:** Compare both ways of finding words, the models, the joined lists and the map of pages. For code the baseline was words alone. The code map waits for Task 11.
- [x] **Step 4:** Measure the time, memory and space. Mark estimates and what couldn't be measured.
- [x] **Step 5:** Try shutting the programs in, reading code and getting text from a PDF.
- [x] **Step 6:** Record the [trial](../../notes/finding-trial.md) and the [answers](../../notes/finding-trial/results.md).

**Result, 2026-12-28.** We used one word rule throughout the library at a time. With EmbeddingGemma 2, all the words gave 40 of 50 against 15 alone. Any word at 0.69 gave 39 against 19. Both joins kept every right answer and said "Nothing fits" 9 times out of 10. We did not test the mixed rule of Task 3.

### Task 2: Drawings

- [ ] **Step 1: Draw,** in Fleece light and dark, large and small window: the search with hits by words and by meaning, why each is there, "Nothing fits", and "By words only"; the map of the pages; a briefing with pages in it; the page "Finding" before and after "Get it ready", with "More options" open (including the guided way for an engine on this Mac), while it works and when something is wrong; the switch at a folder and at a repository; `⌘K` with a name from the code; the map of the code beside the Code tab.
- [ ] **Step 2 (owner): yes or changes.** Nothing is built before.

### Task 3: Core: passages, and two lists made one

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 23, Step 4, adds the beginning of a word, and overdue pages lower as a setting.*

**Files:** Create: `crates/core/src/find/{mod,passages,order,join}.rs`. Test: `crates/core/tests/find_passages.rs`

**Interfaces — Consumes:** the pieces of stage 7's Task 3 (`pages/pieces.rs`). **Produces:**
```rust
pub enum Kind { Issue, Comment, Decision, File, Page, Note, Code }
pub struct Ref { pub kind: Kind, pub id: i64, pub version: i64, pub from: u32, pub to: u32 }   // the exact place, in that version. Two equal paragraphs are two
pub struct Passage { pub at: Ref, pub heading: Vec<String>, pub text: String, pub print: [u8; 32] }   // of exactly what the model gets: `for_numbers`, so with the name and the headings. It only says "the same", never which one
pub fn passages(kind: Kind, id: i64, version: i64, name: &str, text: &str, words: usize) -> Vec<Passage>;
pub fn for_numbers(name: &str, passage: &Passage) -> String;
// Counted { at, length, times: Vec<u32>, meaning_ready: bool }
pub fn by_words(asked: &str, seen: &[Counted], share: f32) -> Vec<WordHit>;  // WordHit { at: Ref, all: bool, meaning_ready: bool }
pub fn join(exact: &[Ref], words: &[WordHit], meaning: &[(Ref, f32)], bar: f32, depth: Size, offset: usize) -> Vec<Found>;   // Found { at: Ref, why: Why }, enum Why { Words, SomeWords, Meaning, Both }
```

**Which words count.** Reuse `all_typed` and `any_of` from `search.rs`. Keep the union. All the words qualify whatever the share. For partial matches apply the share (0.69 at first). A passage is ready only when both it and this question have numbers from the same model. With meaning off, `--words`, a failure or a timeout, none is ready. Work out the order over visible passages only, with the name and headings as title (weight 5), the passage as body, and BM25 as in the trial (k1 1.2, b 0.75). Leave the old search and the check for duplicates alone.

**What gets a place in the join.** All-word hits and waiting partial hits get a word rank. A ready partial hit can enter the join by meaning alone. If it falls below the bar or outside the chosen depth, keep it in the rest of the word list as `SomeWords`. Keep that list in word order and skip anything already shown, including exact hits. Apply the offset and limit last. Even one partial hit rules out "Nothing fits". A "Closest by words" suggestion below the share does not.

**Why try this.** With "any word" the trial put "can a worker approve what it made itself" sixth. With all the words it came third. Keep partial matches below the join so they can still be found without giving them an extra vote. The trial compared two whole lists. It cannot tell us how many answers this rule keeps while the library fills up.

- [ ] **Step 1: Write the failing tests:**
```rust
any_word_is_enough_only_at_or_above_the_share()  // just below, at and above 0.69, a different setting, no words, a hidden row
words_alone_find_19_instead_of_15()             // trial library, at least 9 of 10 "Nothing fits" (10 in the trial)
all_words_stay_even_below_both_limits()         // waiting, then ready, also an exact phrase
a_partial_hit_survives_getting_numbers()        // at 0.69, then ready below the bar: once below the join, "Some of the words", never "Nothing fits"
                                                // also try a14, passage 638: a partial hit at 0.69, cosine about 0.674 with 768 signed bytes
a_partial_hit_can_move_up_by_meaning()          // at the bar: once, no word vote. Outside the depth: still there by words. Check across pages
waiting_passages_use_any_word_in_the_same_search() // the first finished passage counts at once
no_question_numbers_put_every_passage_on_words_alone() // off, --words, late or broken
the_two_whole_library_joins_reproduce_40_and_39() // run in Task 4. Both joins say "Nothing fits" 9 of 10 times
a_passage_ends_at_a_heading()                    // and never inside a table's row or a piece of code
a_paragraph_stays_whole_up_to_300_words()        // a longer one is cut between sentences; one sentence of 1,000 words between words, also Japanese without spaces
all_passages_together_are_the_text()             // 1,000 random texts, and stage 7's 60 notes
one_changed_word_changes_one_passage()           // by `print`; the others keep theirs
another_name_or_heading_changes_what_stands_below_it()   // by `print`: the same words mean something else under another heading
two_equal_paragraphs_are_two_places()   a_place_of_an_old_version_says_so()
the_order_by_words_knows_only_what_was_given()   // rows that turn FTS5's own order around are put in and left out: the same answer
exact_ones_stand_first_whatever_meaning_says()
places_are_joined_as_the_formula_says()          // 1/61 is below 2/62. Place 51 adds nothing until the depth is raised
below_the_bar_only_a_word_hit_stays()    two_equal_ones_keep_their_order()    // the same question, the same answer
```
- [ ] **Step 2: Run them (they fail), implement, run, commit.** Leave the comparison with real numbers for Task 4. `git commit -m "core: cut texts into passages and join two lists of hits"`

### Task 4: `finder`, and when it works

**What the trial timed.** On a busy Mac, 5,000 short pages would take about 17 minutes, 5,000 very long ones like this project's papers about 30½ hours. Both are estimates from 1,094 seconds for the library, with 16 pieces sent at once. In the trial the first question took 0.79 seconds, a warm one 24 ms, before the search itself. With the program shut in, 0.6 seconds and 26 ms. So a first question can go by words. Peak memory in the library run was 713 MB.

**How many pieces go to the model?** [The trial's cut](../../notes/finding-trial/cut.py) already gave 2,517 passages of up to 300 words. It sent 5,417 pieces of up to 120 words (200 characters for Japanese), repeating the title. This plan tries one piece per passage where it fits. On that library that would be 2,900 fewer pieces, about 54% fewer, if all fit. The text of every passage still has to be read. Neither the time saved nor the answers are known.

**What to send, in both (a) and (b).** Use EmbeddingGemma 2 for text. Begin a question with `task: search result | query: ` and a piece with `title: … | text: `. For the title join the name and headings with spaces, or use `none`. For code use the file and name. Ask for the mean over tokens. Make each row length one, average the rows of a passage and make that length one again. Round each of the 768 numbers to a signed byte for each passage and question. Restore unit length for comparison. Never accept a cut-off input. Split a long passage for the model only. Count the way of cutting and preparing the text as part of the model version.

**Who can reach what?** The server watches the programs it starts. The run of `finder` that reads code gets bytes only. The run that asks for numbers gets only its texts and the way to ask this one engine. It can never open a project file. Reuse stage 12's checks of the listener before and after connecting, on the very connection that carries the text. Keep keys out of arguments, the environment, logs, the database and the page. Never pass on a paid key.

**When we start the model's program**, use the trial's `sandbox-exec` rules. Allow only its executable and libraries, the Mac's libraries, `/dev/null`, `/dev/urandom`, the model, the read end of its pipe and a listener on one port at `127.0.0.1`. No writes to files, outgoing connections or starting another program. Pass a fresh random key as one line on standard input and close the pipe. Give `llama-server` the file name `/dev/fd/0` for [its key option](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md). On macOS that opens the inherited descriptor (see `man 4 fd`). Only that fixed name appears in `ps`. Use a separate private pipe to give the same key to the run of `finder` that asks for numbers.

A temporary file readable only by the owner could still be read by another program under the same account. The pipe leaves no such file. The key guards against other users on the Mac and a web page that finds the port. It cannot protect against a program with the owner's access to the processes themselves. Check a missing key and the right key on `/v1/embeddings` itself before sending texts. The health check is public. If the pipe or the check fails in the box, stop the program and go on by words.

Use `--offline --host 127.0.0.1 --port PORT --embedding --model FILE --pooling mean --device none --gpu-layers 0 --no-op-offload --no-webui --api-key-file /dev/fd/0`. Send the texts in `input` to `/v1/embeddings`. Start on the processor. Offer the graphics chip only after it works shut in and the same tests hold. Never open the box to get it working.

**`finding.db` knows nothing about who may see what.** That is asked anew for each question, so a page that becomes private is gone from the next answer, though its numbers are still there. Its places are swapped as a whole with each new version of a text, in one change, and numbers that no place names any more go in the same change. So only the newest version of a text is in there, and `version` says which. **What comes late is thrown away:** each batch carries the number of its round. Switching off, "Make it all anew", another model and emptying begin a new round, and an answer of an old one is not kept. **The file has one number for its form and no numbered steps like the main database:** if the number isn't the one that this version of Nonlinear knows, the file is made anew, since nothing in it is the truth. **Two passages share their numbers only if name, headings and words are the same, and nobody can tell:** a new passage is found by meaning only after its turn, also when its numbers are there already. Else an agent could write a guess on a page of its own, and see by the time it takes whether a hidden page says the same.

**Files:** Create: `crates/finder/`, `crates/server/src/find/{work,finder,engine}.rs`, `crates/core/src/find/meaning.rs`. Modify: `emptying.rs`, `remains.rs`, `scripts/` for the release, the list of licenses. Test: `crates/server/tests/{finder,left}.rs`, `crates/core/tests/meaning.rs`, `crates/app/src/start_tests.rs`

**Interfaces — Produces:** `finding.db` with `models(id, name, version, size, bytes, made_at)`, `numbers(print, model, numbers BLOB, PRIMARY KEY(print, model))` and `places(kind, id, version, from_byte, to_byte, print, PRIMARY KEY(kind, id, from_byte))`; then
```rust
pub enum Asked { Question, Passage }
pub struct Numbers(pub [i8; 768]);
pub enum NoNumbers { NotReady, Busy, Broken(String) }
pub trait Meaning { fn numbers(&self, texts: &[String], what: Asked) -> Result<Vec<Numbers>, NoNumbers>; }
pub struct Work { pub print: [u8; 32], pub text: String }
Store::finding_to_do(&self, at_most: usize) -> Result<Vec<Work>, CoreError>;
OwnerOp::{GetReady, MakeAnew, StopFindingWork, RemoveDownloads};
pub struct FindingProgress { pub done: u64, pub total: u64 }    // pages, for the owner
```

- [ ] **Step 1: Measure before building on the new cut.** Run Task 3's comparisons first on the trial library (public papers at `6f20fc5a` and the shop), once with the trial pieces, once with whole passages. Use the same 20 questions in `for-the-bar.jsonl` to recover the unrounded limit for meaning. Pick the middle of the best stretch for the sum of the share right among 13 and the share correctly empty among 7. Hold both limits fixed across cuts. Compare places, wins and losses on the 60 questions and the 30 for code, piece counts, cut-offs, time and memory. Keep the two whole-library joins as controls. Score the mixed rule separately with none, alternate passages and all prepared. Check that every qualifying word hit stays reachable and count changes to the first five and to "Nothing fits". Record both runs in `finding-results.md`. If results change, repeat and explain the difference before relying on them. Keep the trial cut if the new one loses right answers or gives more false hits. Never tune on the questions being judged.
- [ ] **Step 2: Write the failing tests,** with a small stand-in that gives fixed numbers:
```rust
a_new_text_is_found_by_words_at_once_and_by_meaning_within_a_minute()   // on a Mac with nothing else to do
only_changed_passages_are_worked_on()            // one word in a page of 200 passages: one; another name of the page: all 200, found by words until then and never by the old numbers
nobody_waits_for_it()                            // 5,000 pages, three agents. Claims and saves take at most a tenth longer in turns with and without it. The window keeps answering
newest_and_most_used_pages_come_first()          // the first finished passage is found while the next batch waits
finding_shows_pages_done_and_resumes_after_a_stop() // no page counted twice, no lost work
questions_go_before_the_next_batch()             // never hold a write transaction open to ask the model
the_program_stops_after_two_quiet_minutes()      // the time can be changed. No child survives a hard stop
it_rests_while_the_mac_is_busy()   and_on_battery_if_so_set()
a_question_goes_by_words_when_its_time_is_up()   // 0.3 seconds at first, and the answer says "By words only"
finder_that_dies_hangs_or_lies_is_started_again()   // wrong count, wrong length, not a number: nothing of it is kept
the_code_reader_has_no_key_file_or_address()     // probe each box from inside
the_run_asking_for_numbers_can_reach_only_the_model()
the_model_we_start_reads_only_its_files_and_cannot_write_or_connect()
the_model_we_start_runs_on_the_processor_at_the_lowest_priority()
a_missing_wrong_or_old_key_gets_no_numbers()     // a second program on this Mac, then a fresh start
another_listener_gets_neither_key_nor_text()     // change the listener in the middle
the_key_goes_by_pipe_inside_the_box()          // no key on disk, in ps or in the environment. A closed empty pipe must fail the access check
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
where_an_engine_runs_is_for_display_only()      // same choice for each RunsWhere, even ThisMac with a forwarding test engine
the_warning_comes_before_the_first_text()       // no redirect or proxy in our own connection
switched_off_nothing_of_it_runs()                // no `finder`, no new numbers, the words-only rule of Task 3
```
- [ ] **Step 3: Run them, implement, run.** Give `finder` and any model program we start the lowest priority. Take 32 passages at a time at first. Start with the newest and most used pages. Give a question the next turn before another batch. Publish finished passages as they come. "Finding" shows pages done out of all, also after a stop. Stop only programs we started after 2 quiet minutes. All these settings can be changed. Keep the minute for a changed page on an idle Mac, the 0.3 seconds for a question and the 1 GB for memory as in the table.
- [ ] **Step 4: An engine that answers on this Mac, under "More options".** First fail `the_walk_works_without_a_download()`, `a_wrong_model_or_width_gets_no_text()` and `an_engine_already_running_is_left_running()`. Under "More options" guide the owner through stage 12's list, show where to put the model, show the warning in (b) and let the owner choose before the first question. Then check with a harmless question for 768 finite numbers. For llama.cpp started here use the box above. For any engine already running use stage 12's own connection and key handling. Have `finder` ask through that connection. Never claim to shut in, set the priority of or stop a program somebody else started. If the engine or model can't be checked, explain how to choose another and go on by words. Run the tests again.
- [ ] **Step 5: One press, "Get it ready".** First fail `nothing_is_fetched_before_get_it_ready()`, `both_fingerprints_must_match_before_use()`, `a_stopped_download_never_runs()`, `one_press_removes_only_our_two_downloads()` and `downloads_alone_never_start_an_empty_database()`. Follow the [safe start](../specs/2026-12-25-safe-start-design.md). In `crates/server/tests/left.rs` use `says_so` on `models/` with either file or a partial download, one at a time. In `crates/app/src/start_tests.rs` add those cases to `whatever_is_left_of_an_old_one_keeps_a_new_one_from_beginning`. With a missing or empty database, even without the note, the app must report the loss and create nothing. An empty folder or only the Mac's own entries still allows a first start. Pin the two versions, sources, sizes, licenses and SHA-256 fingerprints in Nonlinear. Show both sizes, sources and licenses before "Get it ready". Only that press lets Nonlinear fetch them once. Check both files before use, including after a restart. After the database opens, put both files and unfinished downloads under `models/` in the data folder, out of backups and exports. Add that name to `ONCE_THERE_IS_ONE` in `crates/core/src/remains.rs` so the usual checks cover it, including a folder nobody can read. If either check fails, use neither and offer to try again. One press stops the work and removes both copies, leaving the owner's own files alone. Run the tests again.
- [ ] **Step 6 (real Mac):** Try each available way with this project's papers, shut in where we start the program. Check the chosen cut and the signed bytes against Step 1. Compare 200,000 passages in 50 ms, time claims and saves in turns and use the window during the first 5,000 pages. Record the load and results. The trial's claim timings were for a different model. **Commit.** `git commit -m "finder, server: work out what texts mean"`

### Task 5: One search

*(The guide, 2026-12-29: `Finds` gets a group of its own at its end, `guide`, with the articles that fit: [the guide](2026-12-29-the-guide.md), Task 9. They are not kept in the database, because they aren't the owner's data.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 21 keeps what was asked and not found.*

**Files:** Create: `crates/core/src/find/search.rs`, `crates/wire/src/find.rs`. Modify: `crates/core/src/{search,brief_facts}.rs`, `crates/server/src/call.rs`, a numbered file in `migrations/`. Test: `crates/core/tests/find.rs`, `crates/server/tests/find_old.rs`

**Interfaces — Consumes:** `Ctx`, `Reach` and `seen` of 9e's Task 2. **Produces:** a new `Op::Find { words, limit, how: How }` with `enum How { Best, Words }`, answered with `Finds { hits: Vec<FindHit>, by_words_only: Option<String>, closest: Option<FindHit>, more_from: Vec<(String, u32)> }`; `FindHit { hit: Hit, at: Ref, heading: Vec<String>, why: Why, checked: Option<Checked> }` (`Checked` from 7a's Task 5; nothing until that is in). **`Op::Search` stays as it is,** with its bare list, for an older `non`.

**`How::Words`** skips the model and takes Task 3's words-only rule. `Best` uses Task 3 for both ready and waiting passages. Never let a hidden passage decide which rule applies.

**A place for each kind in the index.** Today a row's number is `id * 3 + kind`, and whatever isn't an issue or a comment counts as a fact. So new kinds get an index of their own, `search_texts(kind, id, name, body)`, and the old one stays. A query asks both.

- [ ] **Step 1: Write the failing tests:**
```rust
refunds_finds_giving_money_back()   an_id_a_name_and_a_whole_phrase_stand_first()
hidden_texts_change_nothing()                    // a page that agents can't see, closed folder, other team, trash: with rows made to turn FTS5's order around, search and the briefing's decisions are the same byte for byte
a_text_hidden_after_it_was_read_is_gone_at_once()   // "Your agents" in "Share…" set to "Can't see it", moved to another team, its folder closed: from hits, order, counts and "nothing fits", by words and by meaning. Back again, it is found again
a_reader_that_nobody_knows_sees_the_least()      // a call of `non mcp` without an agent
a_hit_opens_the_very_paragraph()                 // with two equal headings and two equal paragraphs; changed since: "This was changed since"
an_old_page_says_so_in_its_hit()                 // never checked, due, changed since. With 7a
outside_text_is_marked_and_two_of_one_author_at_most()   // the rest is counted and can be asked for
nothing_fits_is_said()                           // and names the closest by words, if there is one
a_typing_error_can_still_find_the_page_by_meaning()
a_hidden_ready_page_changes_no_words_only_answer()
an_attached_text_is_found_with_its_issue()       // .md, .txt, .csv; a PDF through PDFKit shut in, as tried in Task 1
one_number_in_every_kind_is_never_mixed_up()     // issue 7, comment 7, fact 7, file 7, page 7: edited, trashed, put back, emptied
a_folder_only_looked_at_leaves_nothing()         // and is found by its files' names and words all the same. Closed later: gone at once. With 7b
an_older_non_still_searches()                    // a real one of the last release against the new server, and the other way round
ten_searches_a_second_with_50000_passages()      // each within 100 ms, not counting the wait for the question's own numbers
```
- [ ] **Step 2: Run them, implement, run, commit.** Expected: 16 passed. `git commit -m "core: search by words and by meaning, within what one may see"`

### Task 6: `non`, MCP, and the briefing

*(The guide, 2026-12-29: `non guide [words]` and the MCP tool `guide` stand beside `non search`: [the guide](2026-12-29-the-guide.md), Task 9. They say how Nonlinear itself works, also while it is stopped. A briefing never has them.)*

*Also see stage [9i](2026-12-29-stage-9i-what-other-apps-do-well.md): its Task 19 adds one more reason for a page in a brief: it describes the files of this work. Its Task 21 takes pairs of close passages from the search by meaning.*

**Files:** Create: `crates/non/src/find.rs`, `crates/core/src/find/map.rs`. Modify: `args.rs`, `mcp.rs`, `help.txt`, `show.rs`, `brief_parts.rs`, `docs/guide/for-agents.md`. Test: `crates/non/tests/find.rs`, `crates/core/tests/map.rs`

Test the shared `non` list output from Stage 1a, Task 13 here. `non_gives_the_total_and_a_way_to_every_part` follows each next command to the end and checks that no visible result is lost and no hidden result counts.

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

*(The guide, 2026-12-29: the search screen shows the articles that fit as its last group, "From the guide", as `⌘K` does by words from the guide's Task 5 on: [the guide](2026-12-29-the-guide.md), Task 9.)*

**Files:** Create: `web/src/screens/finding/Finding.tsx`, `web/src/screens/docs/Map.tsx`. Modify: the search and `⌘K` of 1b, stage 13's table (`SETTINGS`, `Chapter::Finding`), `stories/`. Test: `web/tests/finding.spec.ts`
*(Updated on 2026-12-28, see [One page, several plans](2026-12-28-one-page-several-plans.md): `Finding` sits under **This Mac** in Preferences' grouped left list once Preferences passes six sections, waiting for the owner; the repository switches sit on A repository's page.)*

- [ ] **Step 1: Write the failing tests:** as drawn: why a hit is there, "Some of the words" below the join, the warning in (b) before a choice, "Nothing fits", "By words only" with its reason; a press opens the paragraph and marks it. `the_engine_walk_is_always_under_more_options` covers "More options". `get_it_ready_shows_both_sizes_sources_and_licenses` covers "Get it ready", stopping, trying again and removing both downloads. `progress_counts_finished_pages` shows how many of all pages are done on "Finding", what still works, and hits from finished passages before the last page is done. Try every row of "What can be set", with its sentence only where the table has one, and explanations of words only behind the little "i"; "Make it all anew"; the one switch; the map by keyboard and with VoiceOver; the smallest window.
- [ ] **Step 2: Implement, commit.** `git commit -m "web: show what was found and why, and the map of the pages"`

### Task 8: Attack it and prove Part A

- [ ] **Step 1: The attack,** by a fresh agent with the table above and none of the builders' talk: find out about a hidden page by hits, order, counts, times and errors; get a stuffed text to the top; try to read a file or reach another address from each box, ask for numbers without the key and swap a download; find a word or a number of an emptied text in the data folder; use `finder` to open a file that the fence keeps shut.
- [ ] **Step 2: Measure once more** with the 60 questions in the finished app. Try words alone, then both whole-library joins and the mixed rule separately. Record right answers, losses and "Nothing fits" beside Tasks 1 and 4.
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
each_language_names_what_a_file_makes_and_uses()   // small files written for this, one for each of the six languages above. Include Swift uses, Rust's Type::function() and TypeScript with the JavaScript queries first, as the trial showed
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

**The [trial](../../notes/finding-trial.md) compared code with words alone.** After correcting the signatures, the trial has 3,509 code passages. On the 15 questions without a name, today's words found none. Adding EmbeddingGemma 2 found 10 with 768 numbers and 9 with 256. At 768 the count stayed the same but the duplicate link took the place of the free space check. With a name, today's words found 13 and both widths found 15. With "any word" and 768 the counts were 10 without a name and 14 with one. The map measured in Task 1 was for pages. The code bar is still open. Keep the switch **off at first** for each folder or repository, whatever the result.

**Interfaces — Consumes:** Task 9's places, Task 4's model and Task 3's join. A passage is one function or type with its comment. Put the file and name in the title. Use the same limit for meaning as for pages.

- [ ] **Step 1: Write the failing tests:**
```rust
off_at_first_no_code_goes_to_the_model()
only_the_chosen_worktree_or_folder_finds_code_by_meaning() // even with the same content
a_function_or_type_keeps_its_comment_file_and_name()
generated_ignored_and_password_files_never_go_to_the_model()
code_find_without_a_name_says_why_it_found_the_function()
off_again_removes_its_numbers()   ten_worktrees_cost_little_more_than_one()
```
- [ ] **Step 2: Run, implement, run.** Repeat the 30 questions in `code-questions.jsonl` with the cut chosen in Task 4. First use words and the code map together, then add meaning. Record both groups of 15 for each run. The bar is met only if adding meaning puts a right passage among the first five for at least 5 more of the 15 without a name. If it falls short, say so at the switch. **Commit.** `git commit -m "finder: find code by meaning, where the owner wants it"`

### Task 12: Prove Part B

- [ ] **Step 1: The attack:** a hostile repository (names with line breaks, 1 MB lines, links out of the folder, files made to crash the parser), and a map that tries to give orders.
- [ ] **Step 2: Measure** with 50,000 files and ten worktrees: time, memory, the file's size.
- [ ] **Step 3: Write it into `docs/notes/finding-results.md`, commit.** It says plainly what wasn't tried: whether agents *finish* more with this. `git commit -m "docs: record what the map of the code brings"`

# What this plan leaves for later

Whether agents finish more with the map than without: ten small issues, each done twice, which uses the owner's plan and so needs a yes. An engine on another computer, or a service by one's own key, for the meaning. Suggestions in Triage for issues that mean the same as a new one (9a, Task 6). The owner's own chats by meaning. A line about a page that somebody writes by hand in place of its first sentence. A second sorting by a model. Pictures and sound by meaning. Bringing pages over from other services. Agents in the cloud (stage 10) search through their own list of actions. The phone searches its own copy by words; when the Mac can be reached, it gets the Mac's answer (stage 2's list of calls grows by this one). What others share with you is found on your Mac, by your own numbers; nobody gets yours (9f). "Ask the whole code a question" stays with the orchestrator (6a), which then has these tools.
