# Finding by meaning: what a trial showed

**For the owner.** Finding by meaning with the model that comes with the Mac is not better: together with words it answered 15 of 50 questions, and words alone answered the same 15. It needed 10 more and won none; without a limit for weak hits it would win 7 at best, and then it never says "Nothing fits". Building it would cost a program of its own, about 300 MB on the disk for that program, and from minutes to hours of work for 5,000 pages. A small change that needs no model brings more: if a search doesn't insist that every typed word is there, 19 of the 50 are answered. So I recommend: don't build finding by meaning with Apple's model, make the search by words more forgiving, build the map and the code part as planned, and try one better model (310 MB, free) on the same questions before the idea is given up.

Tried on 2026-12-27 and 28, on an Apple M5 Pro with macOS 26.4.1, **on a busy Mac**: other work ran all the time. What counts was written down and committed before the first number (`finding-trial/what-counts.md`), and nothing of it, of the library or of the questions was changed after that.

## The bar

"Together" is words and Apple's model joined as the plan says, with the bar for "too weak" that the 20 other questions gave.

| | Needed | Words as today | Any word is enough |
|---|---|---|---|
| Right by words alone, of 50 | | 15 | 19 |
| Right together | 10 more | 15: **missed by 10** | 19: **missed by 10** |
| Lost of those with the page's words | none | none: holds | none: holds |
| "Nothing fits", of 10 without an answer | at least 8 | 9: holds | 9: holds |

**The bar isn't reached, so by the plan meaning isn't built with this model.**

## What was right among the first five

| | The page's words (20) | Other words (20) | Another language (10) | Of 50 | "Nothing fits" (10) |
|---|---|---|---|---|---|
| Words as today: each one has to be there | 15 | 0 | 0 | 15 | 10 |
| Any word, if those found weigh enough (0.69) | 19 | 0 | 0 | 19 | 10 |
| Any word, no limit | 19 | 1 | 0 | 20 | 0 |
| Apple's model alone, with its bar | 0 | 0 | 0 | 0 | 9 |
| As today, and Apple's model | 15 | 0 | 0 | 15 | 9 |
| Any word, and Apple's model | 19 | 0 | 0 | 19 | 9 |
| EmbeddingGemma 2, 256 numbers | | | | | |
| EmbeddingGemma 2, 768 numbers | | | | | |
| The map alone: right page among three | 14 | 1 | 0 | 15 | 0 |

- **Won by meaning:** none. **Lost by meaning:** one, "Wann fährt der Bus zum Flughafen?". Nothing answers it, and meaning offered two pages all the same.
- **Won by "any word" over today:** "How many days of holidays does the staff have?", "What does a whole bike cost to send?", "When does the painter fetch the frames?", "How long are gift cards good for?". They use the page's words, but today's search also wants "how", "does" and "the" to be there. Lost: none.
- **Nobody found, among others:** "burglars got in last night" (the page says "After a break-in"), "can I bring my puppy along" ("Dogs in the shop"), "Was tun, wenn es brennt?" ("Fire"), "who clears the snow from the sidewalk" (a German page). These are what meaning is for.
- The place of each right passage, for all 90 questions: `finding-trial/results.md`.

**About the code** (3,524 functions and types):

| | With a name (15) | Without (15) |
|---|---|---|
| Words as today | 13 | 0 |
| Any word, with the same 0.69 as above | 12 | 0 |
| Any word, no limit | 13 | 5 |
| Apple's model, all six ways, no bar | 0 | 0 |
| As today, and Apple's model | 13 | 0 |

Task 11 of the plan asks for 5 more without a name. Meaning brings none. "Any word" brings 5, but only without its limit, so without "Nothing fits".

## Why Apple's model fails here

- **It isn't made for this.** Apple's own header says: "For semantic similarity tasks, consider using `NLEmbedding`." That one, for English, was tried too: 3 of 50 by itself, and with its bar it adds nothing.
- **Everything looks alike to it.** Two passages picked by chance have a likeness of 0.95 of 1 (way 2 below; taking the library's average away, as the judged way does, spreads them out, and helps little). It sorts by language and tone first: "Was tun, wenn es brennt?" finds "Streit im Team", another German page with short orders.
- **It reads 256 tokens.** A piece of 120 words was too long in 802 of 5,417 cases (code: 818 of 4,373), and the end was cut off.
- **The bar had nothing to hold on to.** Right hits and wrong ones have the same likeness. So the best bar on the 20 questions lets nearly nothing through (a likeness of 0.69 in the judged way; that the limit for "any word" is 0.69 too is chance).

**Would another bar or another way have saved it?** Looked at afterwards, so not part of the verdict:

| No bar at all | Alone | With words as today (15) | With any word (20) |
|---|---|---|---|
| 1. Average of all tokens | 13 | 22 | 21 |
| 2. Without those at the beginning and end | 12 | 22 | 20 |
| 3. As 2, minus the library's average | 11 | 21 | 25 |
| 4. As 2, the best piece counts | 13 | 22 | 20 |
| 5. As 3, the best piece counts (**the one judged**) | 11 | 21 | 25 |
| 6. The largest values | 9 | 18 | 18 |

The best of them brings 7 more, not 10, and then no question ever gets "Nothing fits". Joined with "any word", every way also lost one or two questions with the page's words. Shorter pieces help: with one sentence at a time, on the shop's pages only, it found 20 of 38 by itself (by passage 14, any word 15). Joined, that was 18 against 10 or 11 by words without a bar, and nothing more with one.

## What it costs

Load is what `sysctl -n vm.loadavg` said first, on 18 cores.

| | Measured |
|---|---|
| Making numbers, 400 pieces, three times | 15.3, 9.4 and 7.9 s at a load of 11, 13 and 19 |
| The whole library: 2,517 passages, 5,417 pieces, once, with three more such runs beside it | 251 s |
| 5,000 pages, worked out from that | short ones of one piece: 2 to 4 minutes. As long as this project's own docs, 109 pieces each: 3 to 7 hours |
| Memory | 180 MB at most |
| One question, the program has to start first | 0.15, 0.14 and 0.14 s (load 7) |
| One question, model warm | about 14 ms |
| First start of all, no cache yet | 0.8 to 1.1 s |
| Disk, for each program that uses it | 301 MB for one of the models, 384 MB for both, in `~/Library/Caches/<name of the program>` |
| Warmth of the Mac | not measured, that needs a password |

**200,000 passages compared, in a plain table of SQLite** (four times each, load 6 to 7). The rule was 50 ms:

| Numbers | One byte each | Four bytes each | File |
|---|---|---|---|
| 512 (Apple) | 24 to 26 ms | **111 to 120 ms** | 117 and 821 MB |
| 256 | 16 ms | 43 to 48 ms | 63 and 274 MB |

So a plain table is enough with one byte. Held in memory it takes 1 to 7 ms. **One byte or four makes hardly a difference:** the judged way found 11 with either, without a bar. Of the other five one gained two, one lost one, and three stayed the same.

**Claims and comments** by three agents at once, with the real server and `non`, 120 of each in a round, in turns. The model worked at the lowest priority:

| | Alone, three rounds | With the model, three rounds |
|---|---|---|
| Claim, the middle one | 74, 66, 54 ms | 74, 64, 49 ms |
| Claim, 95 of 100 are under | 179, 119, 77 ms | 151, 111, 107 ms |
| Comment, the middle one | 78, 62, 56 ms | 73, 63, 50 ms |

No difference that can be told from the noise. The same with tree-sitter reading 50,000 files beside it (load 13): claims 96, 84, 98 ms alone and 99, 93, 111 with it, comments 95, 83, 96 and 95, 93, 106. So up to about a tenth slower, and one single comment took 2.4 s. Three rounds are too few to say more.

## The order counted anew

With everything in sight it gave the same first five as FTS5 in 160 of 160 searches. With a third of the pages hidden (33 questions left):

| | Right by FTS5's order | Right by the order counted anew | Another first five |
|---|---|---|---|
| Words as today | 8 | 8 | 0 |
| Any word | 14 | 13 | 12 |

It is as good for today's search. With "any word" it lost one: "may I treat myself to staff prices" went from place 4 to 6. That is the price for not letting hidden pages have a say, and one question can be chance.

## tree-sitter

`tree-sitter` and `tree-sitter-tags` 0.26.13, both MIT (0.27.3 is out). **50,000 files, 863 MB, 4.9 million tags: 62.5, 27.7 and 22.9 s** with four readers and 330 MB of memory (load 11, 7, 7). The files were nearly all Rust: the 35,266 that Cargo has here, and 14,734 of them twice. The longest took 0.6 s, none had to be given up, and 2,376 had parts that it couldn't read. Written down as text the tags take 159 MB.

All six languages bring `queries/tags.scm`, and all are MIT. What a small file of each showed to be missing:

| Language | Version | Misses, among others |
|---|---|---|
| Rust | 0.24.2 | `const` and `static`; the values of an enum; calls with a path, `Bike::new()`; calls with a type, `make::<u8>()`; the functions that a trait only names |
| TypeScript | 0.23.2 | By itself plain functions, classes and methods: it needs the queries of `tree-sitter-javascript` (0.25.0) in front, MIT too. With them still: constants, `type`, `enum`, `namespace`, use in JSX, private `#names` |
| Python | 0.25.0 | Attributes of a class; `self.speed`; `A, B = 1, 2`; `type Alias`; use as a base class or decorator |
| Go | 0.25.0 | `const`; `var`; another name for a type; the methods that an interface names; `Make[int](1)` is seen as a type, not as a call |
| Swift | 0.7.6 | **Every use: it names only what is made.** Also the cases of an enum, `typealias`, operators, macros, and which type an `extension` belongs to |
| Java | 0.23.5 | `enum`; `record`; annotations; constructors; fields and constants |

So "used by" can't be said for Swift without a query of our own, and Rust's `Type::function()` needs one too.

## Shut in

With `sandbox-exec`, everything forbidden but what is named. A small program looked from inside the model's box: it could open no file, write none, reach neither this Mac's ports nor the internet, and start nothing.

| | Lives there | What it needs beside the system's own files (`/usr`, `/System`, `/dev`) and its own folder |
|---|---|---|
| tree-sitter | **yes** | nothing |
| PDFKit, the text of a PDF from bytes | **yes** | nothing. English and German came out right; half a file is refused as "not a PDF" |
| Apple's model, Latin and Japanese | **yes** | `iokit-open`, the service `com.apple.mobileassetd.v2`, and reading and writing `~/Library/Caches/<its name>`. Without that folder it can't load |

That service belongs to the Mac, and it is the one that fetches models. Whether a program in the box could have it fetch another one wasn't tried.

- **Stopped hard in the middle, twice:** begun anew, all 640 texts had their numbers once, the same as in an undisturbed run.
- **Where the model isn't there:** loading fails at once with "Failed to locate embedding model", and the Mac fetches nothing by itself. Asked to, it fetched the one for Japanese, Chinese and Korean: **88 MB, on the disk about 7 seconds after the question,** by the time of its folder. The script itself never heard the answer, because it waited on the thread on which the answer comes. Inside a command sandbox the Mac says "not there" of a model that is there.

## EmbeddingGemma 2: what would have to be loaded

It isn't on this Mac, so its columns are empty. LM Studio is here, without this model. `llama-server` is here (Homebrew, 1.2.0). Whether that version knows the model isn't known: Unsloth's guide asks for one with llama.cpp's change 30054.

- **For `llama-server`:** `embeddinggemma-2-Q8_0.gguf` from `huggingface.co/unsloth/embeddinggemma-2-GGUF`, **309,855,520 bytes**. The most exact is `…-BF16.gguf` with 557,950,240, the smallest `…-UD-Q4_K_XL.gguf` with 175,673,856. The guide warns of `F16`. The `mmproj` files are for pictures and sound and aren't needed.
- **Or for Ollama,** which isn't here: `embeddinggemma-2:270m`, 304 to 378 MB.
- Google's page says Apache 2.0, no sign-in, over 100 languages, 768 numbers that can be cut to 512, 256 or 128, up to 8,192 tokens. A question gets `task: search result | query: ` in front, a passage `title: … | text: `.

The questions, the rules and the scripts are ready for it. If it misses the bar too, meaning goes out of the plan.

## How to do it again

1. `python3 docs/notes/finding-trial/cut.py . lib.jsonl code.jsonl` cuts the library (every `.md` at commit 6f20fc5a and the 300 pages of the shop) and the code, and checks that each question has a right passage.
2. The other scripts are over 300 lines together, so they aren't in the repository. `embed.swift` asks Apple's models; `pieces.py` cuts the pieces; `judge.py` and `show.py` count and compare; `after.py`, `sentence.py` and `sentences.py` are the looks afterwards and `NLEmbedding`; `table.py` writes `results.md`; `bytes.py` compares one byte with four; `kill.py`, `probe.swift` and the `.sb` files are the box and the hard stops; `tags/`, `compare/` and `trial_times.rs` are tree-sitter, the 200,000 rows and the claims.
3. The rules in `what-counts.md` are enough to write them anew.

## What isn't known

- **Whether a good model reaches the bar.** This trial says that Apple's doesn't, not that meaning is useless.
- **How real people and agents ask.** One writer made the pages and the questions. 14 of the 20 with the page's words are typed like in a search field, which suits today's search. In real life there are more sentences, and "any word" would win more.
- **How to say "Nothing fits" with "any word".** A limit of 0.69 came from the 20 questions. Looked at afterwards, 0.6 gives the same and 0.5 lets two of ten through. That needs questions of its own.
- **Questions that turned out weak:** "leasing handover paper" and "winter storage bike 60" are too close to their pages, and "can a worker approve what it made itself" has right passages in four places. They stayed as they were.
- Real notes with typing errors, long files of 50,000 lines, a repository in many languages, scanned PDFs, a Mac on battery, and `finder` itself, which doesn't exist yet.
