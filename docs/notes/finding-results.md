# Finding things on 2026-12-31

## Words in 50,000 passages

Three final runs on a shared Mac, in a release build with one build job and one test thread. Each started with a fresh test database. No model ran. The test made 500 pages with 100 short sections each, then searched as the owner. The time includes reading current sources, checking rights, ranking and making up to 200 excerpts. It ends before the server and window.

| Run | First search, building the index | Next ten searches, shortest to longest |
|---|---:|---:|
| 1, build volume | 401 ms | 36–49 ms |
| 2, build volume | 394 ms | 33–47 ms |
| 3, local temporary folder | 392 ms | 27–41 ms |

All 30 repeated searches in the final runs took less than 100 ms. **The first search missed that target.** The index lives in memory. On the next search Nonlinear checks rights again and reuses cuts and words only for unchanged sources. This trial says nothing about a library with many large attachments, several readers at once or a library being edited.

On the build volume, before combining the reads for excerpt authors into one transaction, two runs met the target for repeated searches. Two later runs on the same volume had outliers of 660 and 2,046 ms, then 249 and 222 ms. A run in the local temporary folder took 33–50 ms after the first search. The cause of the pauses is unknown. The final runs don’t rule out more pauses under load.

Before checking that all words were present ahead of the phrase comparison, two of the ten searches took 179 and 182 ms. Each shared a word with every passage. The other eight took 31–40 ms.

```sh
cargo test --locked --release -p nonlinear-core --test find_sources ten_searches_a_second -- --ignored --nocapture
```

## Comparing numbers

On the final runs it took 11.7, 5.4 and 4.8 ms to compare one question to 200,000 synthetic rows, each with 768 signed bytes. This measures the arithmetic on contiguous rows in memory. It leaves out model time, reading and looking up the rows and ranking them.

```sh
cargo test --locked --release -p nonlinear-core --test find_sources compare_two_hundred -- --ignored --nocapture
```

## Joining two lists

The existing long-list test cut 3,150,000 bytes in 22 ms. Ranking and joining 200,000 rows took 19 ms, including 7 ms for the word ranking. The scores for meaning were supplied to the test.

```sh
cargo test --locked --release -p nonlinear-core --test find_passages a_long_text_and_a_long_list -- --nocapture
```

## Still to measure

The tests with a stand-in check the request, answer and fallback. They cannot measure search quality or the load while the real model reads the library. The comparison of the trial’s smaller pieces with whole passages still needs the real model and the trial library. The reader uses the smaller pieces in the meantime.
