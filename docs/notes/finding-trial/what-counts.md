# What counts, written down before anything was measured

The bar is that of the plan (`2026-12-27-finding-things.md`, Task 1). What the plan leaves open is settled here. Nothing on this page, in the library or in the questions is changed after the first number.

## The bar

1. **Right:** one of the question's passages is among the first five.
2. **Better:** by words and meaning together, at least 10 more questions are right than by words alone.
3. **Not worse:** none of the 20 questions with the page's words that words alone got right is lost.
4. **Nothing fits:** at least 8 of the 10 questions without an answer get no hit at all.

All four have to hold. Missed by one is missed. The 10 without an answer can never be "right" by the first line, so the 10 more have to come from the other 50.

## Two kinds of "by words", and both count

- **As today:** every typed word has to be there (`all_typed` in `search.rs`). A question written as a sentence will rarely find anything that way.
- **Any word:** one of them is enough (`any_of` in the same file, used for likely duplicates today). It needs no model.

The plan means the first, so its bar is judged against that. The same bar is judged a second time against the second. **Meaning is recommended only if it holds both times.** Otherwise the gain comes from asking for fewer words, and that is free.

## How words are counted

The table is that of `0001_init.sql`: FTS5, `porter unicode61`, title and body, a title counts five times. Each passage is a row. Its title is the page's name and the headings above it, its body is the passage. Ties go by the place in the library. For "any word" a hit counts only if the words that it has weigh enough: their rarity, as a share of the rarity of all words of the question. That share is found with the 20 questions for the bar.

The order counted anew has the same formula as FTS5 (k1 = 1.2, b = 0.75) and only the rows that may be seen. It is compared with FTS5's twice: with everything in sight, and with a third of the pages hidden (chosen by a fixed seed).

## How meaning is counted

- What gets numbers is the page's name, the headings and the passage. Apple's models read at most 256 tokens. So a passage goes in pieces of at most 120 words (Japanese: 200 characters), each with the name and the headings in front.
- **Ways that are tried:** (1) the average of all tokens, (2) without the tokens that only begin and end the text, (3) as 2, minus the average of the whole library, (4) as 2, and the best piece counts in place of the average of the pieces, (5) as 3 with the best piece, (6) the largest value at each place in place of the average. Beside them `NLEmbedding.sentenceEmbedding`, which Apple's header recommends for likeness, for English only.
- **Which way is judged:** the one with the most right answers by meaning alone among the 13 of the 20 that have one. If two are equal, the one whose right passages stand higher (average of 1 / place). The others are shown too, but the best of them on the 60 is never the verdict.
- **One model for each writing system.** Japanese passages get the Japanese model, all others the Latin one. A question gets numbers from both, and each is compared only with its own model's passages. By meaning alone, the lists are dealt out in turns, the question's own writing first.
- **The bar for "too weak",** one for each model: the likeness at which the share of answered questions that are right, plus the share of the 7 unanswered ones that get nothing, is largest on the 20. If a whole stretch is equally good, its middle.
- **Likeness** is the cosine.

## How the lists are joined

As in the plan: 50 hits deep from each list, `1 / (60 + place)` from each, the sum decides. Each model's list counts by itself. A passage whose page is named exactly like the question, or that has the whole question word for word (two words or more), stands first. Ties: first by words, then by the place in the library. The bar takes out only what came by meaning alone; what words found stays, as the plan says.

## The rest

- **The map alone:** one line for each page, its name and its first sentence. The three pages whose lines share the most different words with the question (stems, as above; ties by the order of the pages). Right: a right passage is on one of them.
- **Code:** a passage is one function or type with its comment, and its title is the file and its name. The same ways, with the same way of Apple's model and bars found with the 20. Task 11 of the plan asks for 5 more of the 15 without a name.
- **One byte or four:** the same questions with each number rounded to one byte. It "finds less" if fewer are right.
- **200,000 passages** have to be compared within 50 ms.
- **EmbeddingGemma 2** isn't on this Mac (looked at on 2026-12-27), and nothing is loaded. Its columns stay empty.
- **What was known before this was written:** Apple's Latin model is on this Mac, the Japanese one isn't yet; both have 512 numbers and read 256 tokens. Nothing else was tried.
- **Its writer knew the questions and the passages.** Whoever makes the questions knows what is asked for, so "in other words" is perhaps easier or harder than in real life.
