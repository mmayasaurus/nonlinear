# Finding by meaning: what a trial showed

**For the owner.** With 768 numbers per passage, the new model took today’s search from 15 right answers to 40 out of 50, and the more forgiving search from 19 to 39. Both kept every answer they already found and said “Nothing fits” for 9 of the 10 questions with no answer. With 768 numbers and today’s words, the latest cut found 10 of 15 pieces of code asked for without a name, up from none. With 256 it found 9. The comparison with the code map is still to come. The model takes 310 MB on disk, and the program used up to 713 MB of memory. On this busy Mac, with the load reading blocked, 5,000 short pages would take about 17 minutes to prepare and 5,000 long ones about 30½ hours. The program also runs when it may only touch what it needs. I recommend adding the model to today’s search, and keeping one byte per number.

Tried on 2026-12-27 and 28, on an Apple M5 Pro with macOS 26.4.1, **on a busy Mac**: other work ran all the time. What counts was written down and committed before the first number (`finding-trial/what-counts.md`), and the rules, source texts and questions stayed the same. The two corrections to the code passages are described below.

## The bar

"Together" joins the first 50 hits from each list as the plan says. The 20 other questions set the limit for "too weak". Each model has to pass against **both** ways of looking for words. Each run used one word rule across the whole library. We did not test the mixed rule for passages that finish at different times.

### Apple's model

| | Needed | Words as today | Any word is enough |
|---|---|---|---|
| Right by words alone, of 50 | | 15 | 19 |
| Right together | 10 more | 15: **missed by 10** | 19: **missed by 10** |
| Lost of those with the page's words | none | none: holds | none: holds |
| "Nothing fits", of 10 without an answer | at least 8 | 9: holds | 9: holds |

**The bar isn't reached, so by the plan meaning isn't built with this model.**

### EmbeddingGemma 2

**The bar holds both times, at both widths.** With 768 numbers the gain is 15 above the required 10 against today's words and 10 above it against "any word". With 256 it is 13 and 8 above. The 10 questions without an answer count only in the last column.

| Words joined with the model | Right among the first five | Better by at least 10 | Lost of those with the page's words | "Nothing fits", at least 8 of 10 |
|---|---|---|---|---|
| As today, 256 | 38 of 50 | 23 more | none | 8 |
| Any word, 256 | 37 of 50 | 18 more | none | 8 |
| As today, 768 | 40 of 50 | 25 more | none | 9 |
| Any word, 768 | 39 of 50 | 20 more | none | 9 |

The limit for "too weak" came from the same 20 other questions each time. At 256 it was 0.717814 (11 of 13 right, 7 of 7 empty), at 768 it was 0.696330 (12 of 13 right, 7 of 7 empty). The counts use the unrounded limits.

## What was right among the first five

| | The page's words (20) | Other words (20) | Another language (10) | Of 50 | "Nothing fits" (10) |
|---|---|---|---|---|---|
| Words as today: each one has to be there | 15 | 0 | 0 | 15 | 10 |
| Any word, if those found weigh enough (0.69) | 19 | 0 | 0 | 19 | 10 |
| Any word, no limit | 19 | 1 | 0 | 20 | 0 |
| Apple's model alone, with its bar | 0 | 0 | 0 | 0 | 9 |
| As today, and Apple's model | 15 | 0 | 0 | 15 | 9 |
| Any word, and Apple's model | 19 | 0 | 0 | 19 | 9 |
| EmbeddingGemma 2 alone, 256 numbers | 18 | 11 | 8 | 37 | 8 |
| As today, and 256 | 19 | 11 | 8 | 38 | 8 |
| Any word, and 256 | 19 | 10 | 8 | 37 | 8 |
| EmbeddingGemma 2 alone, 768 numbers | 19 | 13 | 8 | 40 | 9 |
| As today, and 768 | 19 | 13 | 8 | 40 | 9 |
| Any word, and 768 | 19 | 12 | 8 | 39 | 9 |
| The map alone: right page among three | 14 | 1 | 0 | 15 | 0 |

- **Won by Apple's model:** none. **Lost by Apple's model:** one, "Wann fährt der Bus zum Flughafen?". Nothing answers it, and the model offered two pages all the same.
- **Won by "any word" over today:** "How many days of holidays does the staff have?", "What does a whole bike cost to send?", "When does the painter fetch the frames?", "How long are gift cards good for?". They use the page's words, but today's search also wants "how", "does" and "the" to be there. Lost: none.
- **Won with either width** were "who clears the snow from the sidewalk" and "what to do in an earthquake". Both found the right page first, in German and Japanese respectively. Only 768 won "burglars got in last night", only 256 "can I bring my puppy along". At both widths "can a worker approve what it made itself" came third with today's words and sixth with "any word".
- **Lost with either width** was "does the shop repair wheelchairs with a motor". At 256 "Wann fährt der Bus zum Flughafen?" was lost too. The library answers neither.
- [All 90 questions by name](finding-trial/results.md), with the place of the first right passage and every win and loss marked for each join.

### Code

**The trial compared meaning with words alone.** The map above describes pages. To clear the code bar in [Task 11](../superpowers/plans/2026-12-27-finding-things.md#task-11-code-by-meaning-as-a-switch), adding meaning to words **and the code map** must find at least 5 more of the 15 without a name among the first five. That comparison is still open. The switch stays off at first for each folder or repository either way.

**Which cut each number uses.** All three cuts use the same source at `6f20fc5a`, questions and rules. The 2,517 prose passages, their 5,417 pieces and the questions stayed identical byte for byte.

| Cut | Code passages | Pieces sent to the model | What uses it here |
|---|---:|---:|---|
| Original (`00d13a53`) | 3,524 | 4,373 | Timings, Apple's cut-off count and the two Apple columns in [the tables](finding-trial/results.md) |
| One-line declarations fixed (`c2549695`) | 3,524 | 4,246 | The second Apple comparison and the previous code scores |
| Signatures and bodies fixed | 3,509 | 4,422 | All current word and EmbeddingGemma 2 scores and places for code |

The first fix shortened 104 passages. None was a designated answer. On **both earlier cuts**, 280 functions stopped at a closing parenthesis on the line that opened the body. Two were designated answers. `refresh_comment` (n08) now has 8 lines instead of 6 and `relate` (m13) has 21 instead of 11.

**What the check found.** [The cutter](finding-trial/cut.py) now names each passage missing a body or containing a second declaration at the same indentation and exits 1. It relies on the layout of these files. The new cut passed both checks.

- Rust signatures now run through the return type and any `where` clause to the body. A trait can end a declaration with a semicolon.
- TypeScript signatures now include destructured parameters and their types. Three overload signatures for `MenuSection` stand separately from its implementation and have no body of their own.
- Arrays, calls, arrows with an expression on the next line and types joined with `&` now stop before the next declaration. Generated types end at their semicolon because their fields have no indentation.
- The old cut mistook 15 names in TypeScript imports for type declarations. They are out.

Compared with the second cut, 311 passages changed beyond trailing whitespace. We reused the saved numbers for 3,882 identical model inputs and asked the same EmbeddingGemma 2 file for 540 inputs on four threads. We counted again at both widths with one and four bytes. Apple's model found none by itself and 13 with today's words on each of the first two cuts. It has not been tried on the third.

| | With a name (15) | Without (15) |
|---|---|---|
| Words as today | 13 | 0 |
| Any word, with the same 0.69 as above | 12 | 0 |
| Any word, no limit | 13 | 5 |
| Apple's model, first two cuts, all six ways, no bar | 0 | 0 |
| As today, and Apple's model, first two cuts | 13 | 0 |
| EmbeddingGemma 2 alone, 256 numbers | 15 | 9 |
| As today, and 256 | 15 | 9 |
| Any word, and 256 | 15 | 9 |
| EmbeddingGemma 2 alone, 768 numbers | 15 | 10 |
| As today, and 768 | 15 | 10 |
| Any word, and 768 | 14 | 10 |

**What changed from the second cut to the third.** The same questions crossed fifth place with one byte and four. The word searches alone kept all their scores. Neither join lost a question that its own word search got right.

- **m06, free space for a database copy.** By meaning alone and with today's words it fell from fourth to sixth at 256 and from fifth to sixth at 768. With "any word" it was already outside the first five.
- **m13, two issues that are duplicates.** At 768, `relate` went from below the meaning limit to fifth, alone and in both joins. Without the limit it went from 23rd to fifth. At 256 it still missed the limit.
- **n08, what `refresh_comment` does.** With the body included the right passage stayed first by meaning and in both joins at both widths.

So at 768 today's words with meaning still found 10 without a name, with m13 in place of m06. "Any word" with meaning went from 9 to 10. At 256 today's words with meaning went from 10 to 9 and "any word" with meaning stayed at 9.

## Why Apple's model fails here

- **It isn't made for this.** Apple's own header says: "For semantic similarity tasks, consider using `NLEmbedding`." That one, for English, was tried too: 3 of 50 by itself, and with its bar it adds nothing.
- **Everything looks alike to it.** Two passages picked by chance have a likeness of 0.95 of 1 (way 2 below; taking the library's average away, as the judged way does, spreads them out, and helps little). It sorts by language and tone first: "Was tun, wenn es brennt?" finds "Streit im Team", another German page with short orders.
- **It reads 256 tokens.** A piece of 120 words was too long in 802 of 5,417 cases (original code cut: 818 of 4,373), and the end was cut off.
- **The bar had nothing to hold on to.** Right hits and wrong ones have the same likeness. So the best bar on the 20 questions lets nearly nothing through (a likeness of 0.69 in the judged way; that the limit for "any word" is 0.69 too is chance).

### Looked at afterwards

Would another bar or another way have saved Apple's model? These numbers have no part in the verdict.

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

### EmbeddingGemma 2

Six threads on the processor, one server slot. The command sandbox refused both the change of priority by `nice` and the load reading by `sysctl -n vm.loadavg` with "Operation not permitted". These times include the local request and reply. The 256 numbers come from the same run as the 768.

| Work | Time | Load |
|---|---|---|
| First question, from starting the program through the reply, once | 0.79 s | refused |
| One question with the model warm, middle of 110 asked one at a time | 24 ms | refused |
| Whole library, 2,517 passages in 5,417 pieces, sent 16 at a time | 1,094 s (18 min 14 s) | refused |
| Code, original cut, 3,524 passages in 4,373 pieces | 739 s (12 min 19 s) | refused |
| 5,000 short pages, one piece each | about 17 minutes | projected from that run, load refused |
| 5,000 long pages, like the 47 project documents at about 109 pieces each | about 30½ hours | projected from that run, load refused |

The server used **713 MB** of memory at most (peak resident size). It reported no cut-off input. The estimates use the average time per piece across the whole library. The first question includes opening the model but the Mac may already have held the file in memory. Neither question time includes looking through the table.

**One byte or four.** On the same prose and the third cut of the code, rounding each row and question to signed bytes and making each have length one again changed no answer on the 60 questions or the 30 about code. This held at both widths, alone and in both joins. The same plain SQLite table as before, with 200,000 rows of test numbers, gave these results after the server stopped. Times cover comparing all rows and picking the first 50.

| Numbers | Bytes each | File | Four scans from SQLite, ms | Three scans held in memory, ms | Load |
|---|---|---|---|---|---|
| 256 | 1 | 63 MB | 24, 22, 23, 24 | 2, 1, 1 | refused |
| 256 | 4 | 274 MB | 68, 70, 76, 85 | 15, 4, 4 | refused |
| 768 | 1 | 164 MB | 45, 47, 45, 43 | 3, 3, 3 | refused |
| 768 | 4 | 821 MB | 162, 157, 218, 191 | 14, 12, 12 | refused |

Both widths stayed within 50 ms with one byte. With four bytes neither did in this run. At 768 the slowest one-byte scan had only 3 ms to spare (load refused). I would take 768 with today's words for the two extra answers and one fewer false hit over 256.

### Apple's model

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

**EmbeddingGemma 2: yes, on the processor.** Tried on 2026-12-28 outside of the command sandbox, at a load of about 20, with rules that allow the program with its own libraries, the Mac's libraries, `/dev/null`, `/dev/urandom`, the model file, and a listener on one port of this Mac. In the box the first question took 0.6 s, the next ones 26 ms and a passage of 600 words 2.0 s; without the box 22 ms and 1.6 s. It gave 768 numbers. A small script in the same box could read no file of the home folder, write nothing and reach nothing on the internet. Without the box the graphics chip was about four times as quick for a long passage (0.4 s). In the box it didn't start with the rules that were tried, so what it needs there is open.

## EmbeddingGemma 2: what was loaded

The text model was already here. The file used was `embeddinggemma-2-Q8_0.gguf`, **309,855,456 bytes**. Homebrew's `llama-server` 1.2.0 could read it. Nothing was fetched. No file for pictures or sound was needed.

One model read all three languages. Each question began with `task: search result | query: `. Each piece began with `title: … | text: `, with the page's name and headings separated by spaces, or `none` for an empty title. For code the title was the file and the name. The pieces and questions matched the first run byte for byte before the change of prefix.

The server took the mean over the tokens. Each row of 768 numbers was made to have length one. The shorter row was its first 256 numbers, made to have length one again. As in way 1, the rows of a passage were averaged and the result made to have length one. Each width had one list and one limit across languages. The code kept the limit from the library.

The server warned about the types of two special tokens on loading. The numbers here are for that file and server as they ran. NumPy warned about arithmetic in the comparisons. A second calculation of the same products at higher precision found no nonfinite score and the same first five in the same order for every question at both widths and byte sizes.

## How to do it again

Use a checkout that includes `6f20fc5a`. To repeat the original Apple run it also needs `00d13a53`. The [rules](finding-trial/what-counts.md), questions and shop pages are beside [the cutter](finding-trial/cut.py). Work from the repository root in a fresh temporary folder. The rerun used Python 3.9.6, NumPy 2.0.2 and SQLite 3.51.0 with FTS5. Keep Python's assertions on. The cutter needs only Python and Git. Use a trusted checkout and the Git on your path. It exits 1 for a cut that fails the checks above or if even one listed answer is missing.

For EmbeddingGemma 2, put `llama-server` 1.2.0 on the path and set `MODEL` to the full path of the local file above. [The runner](finding-trial/runme.py) starts it offline on the processor for this run only. It uses four threads and a key through a pipe. The original timing run used six threads. Use only the public trial texts here. This is outside the model's proposed sandbox.

```sh
set -e
d=docs/notes/finding-trial
s=$(mktemp -d)
export VECLIB_MAXIMUM_THREADS=1 OPENBLAS_NUM_THREADS=1
nice python3 -B "$d/test_cut.py"
nice python3 -B "$d/cut.py" . "$s/lib.jsonl" "$s/code.jsonl"
nice python3 -B "$d/pieces.py" "$s"
nice python3 -B "$d/runme.py" "$s" "${MODEL:?Set MODEL to the local GGUF file}"
nice python3 -B "$d/score.py" "$s"
nice python3 -B "$d/score.py" "$s" code
nice python3 -B "$d/validation.py" "$s"
nice python3 -B "$d/validation.py" "$s" code
nice python3 -B "$d/render.py" "$s"
echo "$s/results.md"
```

[The scorer](finding-trial/score.py) prints the limits, scores by group, wins and losses, and changes with one byte. [The shared rules](finding-trial/judge.py) count the words, choose the limits on the 20 other questions, join the lists and find the first right passage. Both widths use the prose limits for code. The result files in `$s` also hold the places without limits. [The check](finding-trial/validation.py) repeats the products at higher precision.

**Apple, separately.** Use a Mac with the Latin and Japanese contextual models already there and Swift with Natural Language. Run outside a command sandbox. Keep `d` and `s` from above. The steps below use the third cut, with complete signatures and bodies. To reproduce the historical Apple columns instead, use the original cutter at `00d13a53` in the same folder as copies of the questions and shop pages, as shown below.

```sh
a=$(mktemp -d)
cp "$s/lib.jsonl" "$s/code.jsonl" "$a/"
# For the historical Apple columns only, run these three lines in place of the copy above.
# cp "$d"/*.jsonl "$d"/shop-*.md "$a/"
# git show "00d13a53:$d/cut.py" > "$a/cut.py"
# nice python3 -B "$a/cut.py" . "$a/lib.jsonl" "$a/code.jsonl"
nice python3 -B "$d/pieces.py" "$a"
nice swiftc -j 4 "$d/embed.swift" -o "$a/embed"
for part in ask lib code sent_en sentences; do
    nice "$a/embed" run < "$a/run/$part.in" > "$a/run/$part.out"
done
nice python3 -B "$d/show.py" "$a"
nice python3 -B "$d/show.py" "$a" code
for study in after bytes sentence sentences; do
    nice python3 -B "$d/$study.py" "$a"
done
nice python3 -B "$d/render.py" "$s" "$a"
echo "$s/results.md"
```

[The Apple comparison](finding-trial/show.py) also checks FTS5, hidden pages and the map of pages. [The tables](finding-trial/render.py) use both sets of scores if given both folders. The model files and generated numbers stay out of the repository because of their size. The separate timing, hard-stop, sandbox, PDF and tree-sitter probes used local builds, folders and machine settings. They do not enter the rankings and are not included here.

## What isn't known

- **Whether the same limits will work elsewhere.** The 20 questions set them for one library. At 256, one more false hit on the ten questions without an answer would have missed the bar.
- **How real people and agents ask.** One writer made the pages and the questions. 14 of the 20 with the page's words are typed like in a search field, which suits today's search. In real life there are more sentences, and "any word" would win more.
- **How to say "Nothing fits" with "any word".** A limit of 0.69 came from the 20 questions. Looked at afterwards, 0.6 gives the same and 0.5 lets two of ten through. That needs questions of its own.
- **Questions that turned out weak:** "leasing handover paper" and "winter storage bike 60" are too close to their pages, and "can a worker approve what it made itself" has right passages in four places. They stayed as they were.
- Real notes with typing errors, long files of 50,000 lines, a repository in many languages, scanned PDFs, a Mac on battery, and `finder` itself, which doesn't exist yet.
