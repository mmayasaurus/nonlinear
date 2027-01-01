# Safe start implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a cut-off run, a start looks through the database, notices a missing log, and keeps a copy of both files before it goes on.

**Architecture:** One new file in the core, called from `Store::open_with` before the first connection of the store. It decides from the files alone, then looks through the database on a connection of its own, closes that, and copies. What it found is kept in the store, and the server says it.

**Tech stack:** Rust, rusqlite 0.43 with the bundled SQLite 3.54.1. No new dependency.

**Spec:** [A safe start after a cut-off run](../specs/2026-12-25-safe-start-design.md). The spec is the authority.

## Global constraints

- A folder in which nobody changed anything is never refused, whatever moment the last run was stopped at.
- A start that is refused leaves every file in the folder as it was, and makes no copy. Only a `nonlinear.db-shm` may be new, as today.
- The newest 20 copies are kept, counted in order. No clock.
- Everything that is refused today is still refused, with the same words, unless the spec changes them.
- No change to the database's tables. Nothing about texts, titles, keys or whole paths in the server's log.
- The rules of AGENTS.md, also for names and private words.

## Review focus

- A first start that was cut off (a journal, no log): must go on, and must not be looked at as if a log were missing.
- `before-start` is a link, a file, or full of things that aren't ours: nothing is written through it or taken away from it; the start goes on without a copy and says so.
- A newer version's database with a log beside it: refused as today, and no copy is made.
- Another program closes the database, and folds the log in, between two of our steps: the copy still has everything, and the start goes on.
- The disk is full while the copy is made: the start goes on, no half copy has a final name, and the notice says that there is none.

---

### Task 1: Look, keep a copy, and tell

**Files:**
- Create: `crates/core/src/before_start.rs`, `crates/core/tests/before_start.rs`, `crates/server/tests/cut_off.rs`
- Modify: `crates/core/src/store.rs` (`open_with`), `crates/core/src/before_start.rs` (`goes_by_its_own_log`, `lacks_its_log`), `crates/core/src/home.rs`, `crates/core/src/troubles.rs` or a file beside it for the notice, `crates/server/src/lib.rs` (after `start_worked`)

**Interfaces:**
- Consumes: `Home` (`database()`), `before_start::lacks_its_log`, `backup_make::is_sound`, `backup_notices::raise`, `files::opened_after_clearing`, `store::rename_in`, `store::sync_folder`, `Store::start_worked`.
- Produces:
  - `pub enum CutOff { No, Kept(String), NotKept, LogGone }` in the core: what a start found. `Kept` has the copy's name in the data folder, for example `before-start/7`.
  - `pub fn Store::cut_off(&self) -> &CutOff`
  - `pub fn Store::tell_cut_off(&self) -> Result<(), CoreError>`: raises the notice, or does nothing for `No`. The server calls it after `start_worked`. If it fails, that is a line in the server's log and never stops the server.
  - `pub(crate) fn before_start::look(home: &Home) -> Result<CutOff, CoreError>`

**The order inside `look`, which matters:**

1. Read the sizes, whether `server.json` is there, and the two numbers from `nonlinear.db-shm`, before any connection is open.
2. The log is gone or empty and `mxFrame > nBackfill`: refuse at once. Don't ask whether somebody has the database open: asking makes a new log and clears the numbers, and the next start would see nothing any more.
3. The log is gone, or it is empty and `mxFrame` isn't 0: ask as `goes_by_its_own_log` does now.
4. If a check is due: open with folding in switched off (both ways, as `open_database` does), refuse a newer version as today, then `is_sound`. An error that SQLite calls damaged or not a database counts as damaged. Any other error is told as what it is. Close it.
5. If the log has something in it: copy into `before-start/partial`, the log first; sync both files and the folder; rename to the next number; sync `before-start`; then take away what is older than the newest 20. Only folders whose name is a plain number count and are ever taken away.

**Steps:** for each, write the test, see it fail for the right reason, build, see it pass, commit.

- [ ] **The numbers.** `the_index_says_how_much_of_the_log_is_in_the_database`: a store with 3 changes and one reader that holds back half; bytes 16 and 96 are what `PRAGMA wal_checkpoint` answers. Shorter than 136 bytes, or no file: nothing is said.
- [ ] **A missing log is refused.** Real program, hard stop, log moved away: `a_start_without_its_log_is_refused` (every file the same, the words name all ways out, with the log back everything is there); `without_the_index_too_it_goes_on_and_says_so` (`CutOff::LogGone`); `an_empty_log_that_somebody_goes_by_is_refused` (another program reads since before the log was moved, somebody looks in with a second connection, then a start).
- [ ] **A damaged mix is refused.** `a_wrong_pair_is_refused_before_anything_is_saved`: a backup's database, an older copy, and another folder's database beside the log with 1, 30 and 150 newer comments. Each start is refused or sound; when refused every file is the same and there is no copy; when it goes on, putting the right two files together gives back every row.
- [ ] **A copy is kept.** `a_start_after_a_hard_stop_keeps_both_files`; `the_newest_20_stay` (12 hard stops, a swap, 6 more: the copy from the swap is there; 30 refused starts in between take none away); `a_link_named_before_start_is_never_followed`; `a_copy_that_cant_be_made_doesnt_stop_the_start`; `another_program_that_closes_in_between_loses_nothing`.
- [ ] **The owner is told.** `the_owner_is_told_once_after_a_cut_off_run`, for `Kept`, `NotKept` and `LogGone`; none after an orderly stop, also not when a reader kept the log from being emptied; a newer one takes the place of the older; the server's log has one line with the copy's name.
- [ ] **Nothing honest is refused.** `every_start_after_a_hard_stop_goes_on`: hard stops at random moments of a first start, a start, work, the copy and a stop, 40 in the suite, hundreds once by hand for the report. Every start goes on and everything answered is there.
- [ ] **What it costs.** By hand, for the report: a start after a hard stop with 10,000 issues.
- [ ] Bring `AGENTS.md` and the words about restoring by hand up to date where they say something else now.
