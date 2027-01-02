# Rules for agents working on Nonlinear

Read these before you change anything. The project owner is "the owner".

- **Costs nothing.** Use no paid service, and no service that needs a card.
  Before starting an agent program, remove paid API keys from its environment.
- **No service of the makers.** Nothing may count on a service that only the
  makers have. Every new web address or host name in a program needs its line
  and reason in `docs/addresses.txt`.
- **Drawings first.** The layout of nearly every screen is approved and stands in
  `docs/mockups/`. `where.md` there says which drawing shows what and what is built.
  Look before you build or change a screen, and build what is drawn.
- **No built-in names.** Put no agent, project, account or person's name in
  code, default data, tests or help text. Tests use `agent-a`, `agent-b` and
  the team prefix `TST`. `scripts/check-names.sh` checks for the sample names
  used in the mockups.
- **No needless refusals.** Before you write a refusal, a limit or an extra step, ask: what does it protect? Words,
  files, keys, money, or what only the owner may do. Nothing: leave it out ([examples with reasons](docs/superpowers/plans/2027-01-01-needless-rules.md)).
- **Never block an agent.** Hooks finish within 2 seconds and always exit 0.
  If the sandbox denies a connection to the server in `server.json`, `non` says so and
  suggests the tools of `non mcp`. If nobody listens, `non` retries for 5 seconds,
  then exits 1 with this message:
  `Nonlinear isn't running. Carry on with your work and try again later.`
  If somebody listens but doesn't answer the first check in time, `non` exits 1 with
  `Nonlinear doesn't answer. Carry on with your work and try again later.`
- **Never lose work.** Nothing is deleted. `trashed_at` hides it. Only the
  owner empties the trash. By itself the program takes away only copies that it
  made (old backups, copies of attached files that nobody changed, and those in
  `before-start/` beyond the newest 20), files that somebody sent, that
  nobody attached for a day and that no draft names, and what a backup folder
  keeps of an attached file once no backup, no other copy of the database and the
  database itself needs it any more. That is set aside in the backup folder first, in `set-aside`, and goes a
  day later, together with the `._` file that the Mac puts beside it on some
  disks. Every start also clears what was left unfinished in `before-start/`, and in `scratch/` the
  folders with our note that names them, but nothing in them that isn’t ours (`crates/core/src/scratch.rs`). When a backup replaces
  a damaged attached file in `files/`, the old file is kept in `files/damaged/` and is never
  cleared by itself; emptying the trash takes away the copies in `files/damaged/` of what it
  removes, and only of that. The file viewer’s “Save as it is…” asks the server
  for the damaged file with `as_it_is`. `crates/core/src/backup_let_go.rs` is the only code that does it,
  and `crates/core/src/backup_needs.rs` says what is needed. Whoever keeps a
  copy of the database in a new place, or lets a database name a file in a new
  way, changes that file too.
- **Nobody waits for the disk with the second backup folder.** It may never answer, and a thread
  that waits for it can't be stopped. So whatever asks it something goes through `ask_disk` in
  `crates/core/src/disk_look.rs`, which gives up after 3 seconds, and at once while an earlier
  question is still out. Only the copying itself waits, in a thread of its own. A test uses
  `a_disk_that_hangs`, never a real disk image: one that hung inside macOS once slowed down the
  whole Mac until it was restarted. What still has the store at the end of the program is left
  behind with `Store::end_without_waiting`.
- **Never refuse a folder that nobody changed,** whatever moment the last run
  was stopped at. `crates/core/src/before_start.rs` decides that.
- **The table files** in `crates/core/src/migrations/` never change once they are in `main`: the
  owner's real work is built with them, and a start refuses a database that other files built,
  before it writes anything. Every change is a new numbered file. Add its number to
  `read_names` in `crates/core/src/backup_needs.rs` after checking `file_tables`.
  In the same pull request it gets its line in `FROZEN` in `crates/core/src/shape.rs`, as its last commit, and the test
  `a_frozen_table_file_never_changes` holds it from then on. Such a file may build a table anew. SQLite doesn't watch what points to it meanwhile, and
  all of that is looked at before anything is saved. It has to keep the highest number that the
  table ever gave out, or an old number comes to mean something new: a table made anew counts on
  from the rows that are left. So with `x_new` filled and `x` still there, the file also says these
  two, before `x` goes. The first is for an `x_new` that nothing was put into:
  `INSERT INTO sqlite_sequence(name, seq) SELECT 'x_new', 0 WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name = 'x_new');`
  `UPDATE sqlite_sequence SET seq = coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'x'), 0) WHERE name = 'x_new';`
  Never `INSERT OR REPLACE`: nothing in that table is unique, so it adds a second line, and SQLite
  goes on from the first, which gives old numbers out again.
  **The history has no mark of its form.** Whoever changes what `before` and `after` of a `kind`
  look like either takes a new `kind`, or does it with a table file that notes the number of the
  last event in the old form. A new column of `events` goes into the guard `events_no_update` too,
  or it could be changed while a line loses its words. A step in Rust does nothing but use the
  connection that it is given, because it is also run on a database in memory. `table_files.rs`
  runs them, and what has to be saved together with an upgrade belongs into its last step.
- **Keep the text for people true.** `crates/core/src/before_start_read_me.txt`
  says what to do by hand after a file of the database was swapped. Whoever
  changes what a start does or keeps, or how Nonlinear is stopped, changes it
  too, and `crates/server/tests/read_me.rs`, which does what it says. The app can
  go back to a backup while it runs: Settings, Backups, "Preview backup", then
  "Restore this backup…". What is read while Nonlinear runs names that way
  first and keeps the way by hand below it, because that is what is left if
  Nonlinear doesn't start: `DAMAGED`, `WRONG_WORD` and `IN_THE_APP` in `error.rs`,
  `damaged` in `backup_notices.rs`, and the text. If a label on those screens
  changes, `web/src/screens/backups/in-the-app.test.ts` says so. What is said when a
  start is refused stays by hand, since there is no window with Settings
  then: `go_on_from` in `error.rs`, and `by_hand` in the app's `reasons.rs`.
- **Going back to a backup never removes anything, and never leaves less than a
  whole data folder.** `crates/core/src/go_back.rs` says at its top what is on
  the disk after each step. A folder whose name begins with `.restoring-` is
  only ever taken away if it has the note in it that names that very folder:
  for a moment, the data folder from before has such a name. After a change
  there, run `GO_BACK_STOPS=300 cargo test -p nonlinear-core --test go_back`,
  which stops a real process hard that often.
- **A backup is from another day.** A database that Nonlinear goes back to, or that somebody
  puts there by hand fresh from a backup, starts without open claims and sessions and without a
  key that works, and the owner hears it: `crates/core/src/put_back.rs`. A copy that has a log
  of its own isn't noticed: one from `before-start`, or one out of Time Machine. The text beside
  the copies says what can come again then. Whoever keeps something else in the database that is only true
  on the day it was saved ends it there too. When Nonlinear itself goes back, the numbers go on
  above those that were given out, so a new table whose numbers stand in other places has
  `AUTOINCREMENT`. If the database before is too damaged to say which those are, the notice says
  that they can come again.
- **Exit codes:** 0 worked, 1 error, 2 stand down.
- **Every change** happens in one `BEGIN IMMEDIATE` transaction that also adds
  an `events` row. Seven exceptions, because they would bury the real history:
  "last heard from" times, with when a brief last held a line of the shared brain
  and whose brief it was, and which full version of a page a shift last read
  so its next edit can be merged, what of a page the owner had in front of them (`page.read.` in the settings,
  written only by `saw_page`, and before their own words become the page), readings of usage (how much of an AI plan is used,
  and tokens by day, also those of the owner's own models), when the newest second copy of a backup was made,
  drafts in the Code editor (including an interrupted save and when the old file was closed),
  what the program notes for itself (which second copy is under way after
  going back, which process it is that `non run` started, how long each of the
  owner's own models took to start last time, when each of the 256 parts of the
  attached files was read last for backups, which files were found damaged or
  missing until they are right again, which are being put back until the owner
  has heard of it, which attached files couldn't be put back without changing
  the backup counts, which files were sent, that its database was put back from
  a backup until the owner is told, and that no key from before opens anything
  then, that the numbers in the copy of a backup go on above those given out
  (one line in the history says that all the same), from which number on a team
  goes on that a backup doesn't have, which table files built it, how far the
  emptying of the trash has come, that the name of a folder goes with that once
  its agent has left,
  that an answer told an agent of an issue that it was given,
  what an API key has left, at which mark it reminded, and which chats wait until an account begins again,
  up to which change a chat was given the picture of a canvas,
  that another shift asked an already-open question,
  up to which line of the inbox the Mac was told,
  what is left of a removed account’s folder, what it knows of a repository
  on GitHub that nobody is shown, such as the newest commit of a pull
  request, how far back a change on GitHub can move
  an issue after going back, the word for names in the Keychain if a database
  has none, the name of a key there, the models a provider offers, when the public price list
  was requested and the rates it gave (price_checks and public_prices), and the estimated
  and reported cost of each request, cached shapes for drawing a canvas,
  which numbers of an AI account’s usage the owner was told of, which chats wait for a
  limit to start again, that it took a message of a chat to send it, what an AI
  program calls its own copy of a chat, which model answers there, and with which model a
  run worked and how hard it thought), and
  the words of an answer in a chat as they come, at most twice a second for all
  chats together, with a line of Nonlinear's own in a chat and the files that an answer changed. The owner's message
  has an `events` row, and so has the end of each answer. They are saved in such a
  transaction too. Nobody decides them, so there is nothing to undo.
  The background check records `docs.copy.*` without history so it skips copies that are
  already gone or that another program changed. Only a confirmed save’s unchanged displaced
  copy can go, after at least an hour and only when the Mac finds no other process holding it open.
- **Who checks an agent's work** is decided in one place: `who_checks` in
  `crates/core/src/proof.rs`, for a finished issue and for a pull request, by the nearest line
  of the table `who_checks`. For many issues at once take `who_checks_each` from there, and
  for whether work is done as soon as somebody says so, `nobody_has_to_look`. Read the table
  nowhere else to decide something.
- **What agents have to follow** is in `crates/core/src/house_rules.rs`, the page "Rules"
  (`web/src/screens/house-rules/`). What Nonlinear does by itself is an automation, in
  `automations.rs` and `web/src/screens/rules/`. `goes_for` is the one place that says for whom a
  rule counts, and one function writes the words, so the page shows what an agent reads. A shift
  hears its rules with its notices: `house_rules_heard` has the version of each that it knows, and
  whatever begins its conversation anew calls `tell_again`. Only the owner writes a rule. Never make
  one of a text from an issue, a file or an agent. A project's name never stands in the words
  for an agent, because somebody outside can have written it.
- **What the owner is told** is a line in `inbox`, written by `inbox::tell` in the
  same change as the event that it is about. A line keeps no words: who did it and
  what was said are read from that event each time. What the owner does makes no
  line. How many things wait is worked out in `crates/core/src/inbox.rs` and nowhere
  else. A kind of event that can make a line, change what one says, or change how
  many things wait, names `Part::Inbox` in `changes.rs`. Whatever gives, counts or
  marks lines goes by `whose`, because later other people get lines too. The table
  has no list of kinds: a new one goes into `InboxKind`, and a version that doesn't
  know it shows the line plainly.
- **No secrets** in the repository, logs or database. Keys are stored only as
  SHA-256 hashes.
- **Test copies only.** The stage 1a server refuses to run on the real data
  folder, `~/Library/Application Support/Nonlinear/`. It needs
  `NONLINEAR_HOME` set to another folder.
- **The real `gh` has the owner's sign-in.** No test and no agent's build starts it.
  A server asks GitHub only if `Settings::github` says where the program is, and
  usually it says nowhere. Tests give the path of a script, as
  `crates/server/tests/github.rs` does. With `nonlinear-server --window-for-tests`
  that is `NONLINEAR_GH`. In `crates/server/src/gh.rs`, `is_known` allows only the rate
  limit and the repository list. `Question::look` sends the fixed read-only GraphQL query.
- Every message a person might read is plain English. All errors are handled.
  No debug printing.
- For screen text, command help and the guide, follow [How Nonlinear talks](docs/how-the-app-talks.md).
- Checks never run on the owner's Mac as a GitHub runner. Agents may build and
  test there.
- Each task is one branch, one worktree and one pull request. The pull request
  says what was tested, what was only written, and what could still break. It
  merges when checks pass and every actionable review comment is dealt with.
- Before you use a library call for the first time, read that library's current
  documentation. The pinned versions are in `Cargo.toml` and `web/package.json`.
  Don't move `rusqlite` past 0.43 until `rusqlite_migration` accepts the newer
  version.
- A change to the tables is a new numbered file in `crates/core/src/migrations/`,
  never a change of one that is there, not even of a comment. `0001_init.sql` and
  `0002_chats.sql` were closed on 2026-12-30. Think of what is lost for good if it
  isn't recorded from the first day on: that can't be made up for later.

## Finding your work

From the day that the owner opens the finished app for the first time, the work on Nonlinear is in
Nonlinear. The commands are in [the guide for agents](docs/guide/for-agents.md). What is different here:

- If the owner asks whether Nonlinear is ready for the first real use, look at two things: the finished
  app is in Applications, and `FROZEN` in `crates/core/src/shape.rs` has a line for each table file.
  Without the second, a later version refuses their work. Then the answer is no.
- Sign on in the worktree that you work in, then `non next`. Somebody's work that needs a check
  stands first there. Take that before anything new.
- **The issue says how far a task is, and the plan that it names says how it is done.** Put the
  ID of the issue into the name of the branch.
- If the brief says "The owner decides first", don't begin without an answer. If nobody has asked
  yet, `NONLINEAR_AGENT=NAME scripts/bring-plans.py --do --in-turn` does. Run that too when an issue is
  done, or a plan changed: it asks what is next, and brings new tasks along.
- Only the owner adds projects. `scripts/bring-plans.py --projects | pbcopy` puts the list of them on
  the clipboard, and the owner pastes it into "Add a project".
- **A line under "Done means" that begins with "The owner has" is for the owner alone.** Ask with
  `non ask`, and prove the line with their answer. Never pass a check over it without one.
  About new drawings the owner has answered for all of them: they count as approved. Show them, say
  that in the proof, and go on.
- Prove each line before you say `non done`. That goes through without, and the next one has to guess.
- Helpers that your session starts count as the same run as you. If one of them checks your work, it
  waits for the owner. So the check comes from a session that somebody opened by itself.
- **The everyday data folder is touched by the app and by `non` alone.** Never open, copy or read it
  in another way, and point no server and no test at it.

## Checks to run

```sh
cargo fmt --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
scripts/check-names.sh
scripts/check-private.sh
scripts/check-addresses.sh PROGRAM…
```

After a change to a plan in `docs/superpowers/plans/`, or to `scripts/bring-plans.py`, also run
`scripts/test-bring-plans.py`. It says in a sentence what no longer fits, and where to mend it.

`check-addresses.sh` checks built programs, `web/dist`, `crates/app/pages`, and (with
`--source`) our source folders against `docs/addresses.txt`. Pass `--all` when giving it
everything at once to print lines in `docs/addresses.txt` that no file uses any more. A host
name without `http` in front may not be found in a compiled program, so write its line anyway.

A script that a test or the server starts, such as one in the place of git, is written with
`stand_in`, and the path of a program that was just built comes from `built`. Both are in
`crates/core/src/testing.rs` and see to its first start, which takes long on a Mac.

`check-private.sh` skips itself, and says so, on a computer with no private word list.
If a list is set up but can't be read, it fails.

To try the kit against 26 ways a carrier can go wrong, run this in a build folder of your own.
It builds a temporary copy and tries one fault at a time.

```sh
cargo test -p nonlinear-carry-kit -j 4 --locked --test kit the_kit_notices_each_break_on_a_line -- --ignored
```

Before uploading, run the workspace clippy command above on your Mac. Every pull request runs the
guards. One that isn't only plans and notes also runs the licenses, holes and web checks. The longer
checks go by `scripts/what-changed.sh`. A file that it doesn't know runs all of them, so a new kind of
file belongs in it. Clippy looks at `nonlinear-app` in `mac`, at its everyday form in `app`, and at
everything else in the Linux part `rest`.

Linux has seven Rust parts (`scripts/rust-part.sh`) and eight browser shards. Three jobs run on Macs.
`mac` builds once for the Rust tests that go by the Mac and the tries in real windows. Either can run
alone, and most changes of the page need neither: the tries are for the app, the server and how a page
gets its key. `app` checks the finished app, if a pull request changes how it is put together or what only a
release build does; else that waits for the round on `main`. `texts` measures how long the Mac's own
letters hold a page up.
GitHub gives five Macs at a time for all pull requests together.

`scripts/browser-part.sh` runs a part of the browser tests: two at a time, and one at a time those that look
at the clock. Give a test that measures time the tag `@clock`: `test('…', { tag: '@clock' }, …)`. The tests
of very long texts run on Linux only if something changes that lays them out. On a pull request a browser
test that fails is tried once more, and the list at the end calls it "flaky" if it passes then. That is for
a busy computer, not for a mistake that comes and goes: `main` and the night try nothing twice, and what
they find gets its cause looked for.

**What is left out isn't lost.** Each push to `main` runs all Linux jobs. If `main` has changed, it also
gets a full round on Macs every eight hours, with workspace clippy and the whole Rust suite (`checks`),
the whole browser suite (`e2e (1)` to `e2e (4)`, two at a time), the finished app and its clippy checks (`app`), and just
the real windows in `mac`. It takes three Macs at most, so two are left for pull requests. "Run
workflow" at the workflow "CI" does that for any branch at once. A red round on `main` comes before
everything else.

**A mend needs no test of its own, and neither does a new piece for each of its cases.** Write a new test
only if the mistake could come back without anybody noticing, and no test that is there would catch it.
One more line in a test that is there is better than a new one. Not for wording, for each value of a
list, or for what the types hold already. How you know that it works belongs in the pull request, not in
a test for each sentence of it. A test that never caught anything another one doesn't catch too can go.
This goes before a plan's "write the failing test" and before a bot that asks for more tests.

**The checks have a budget.** From the upload to the last check a pull request takes at most 25
minutes, and a usual one at most 10 minutes on Macs. If three in a row take longer, the next piece of
work is to look through the checks: what runs twice, what the change can't touch, and which tests take
longest and whether they still earn it.

Pushing a `try/` branch or starting `.github/workflows/try.yml` runs the Linux Rust and browser
parts before a pull request. `scripts/rust-part.sh --check` runs in `guards` to verify every
non-app crate and test file lands in the seven parts once.

On pull requests and on `main`, `guards` checks addresses in the source and `crates/app/pages`,
and `web` checks `web/dist`. Three Linux Rust parts check the programs their tests build:
`server-1` checks `nonlinear-server`, `non` checks `non`, and `rest` checks `kit-carrier`. The
same parts do this in `try.yml`. The Mac job `app` checks the finished app, including its
release copy of `non`, and the page files before compression.

Both `calls_nobody` test files need the Mac's `sandbox-exec`. They still have a place in
the seven parts, but compile to no tests on Linux. On a Mac, `mac` runs them on pull
requests and `checks` runs them with the whole workspace on `main`.

Every night at 08:23 UTC on `main`, `.github/workflows/night.yml` runs long random walks,
hard stops, store courses and slow tests on Linux. To choose a count, start `Night` in Actions.
Each failed part keeps its log for 14 days. The first line from the script gives the command to
repeat that part with the same seed on a Mac. The exact moments of hard stops can differ.
For a short run, try `scripts/night.sh walks 20`. The other parts are `more-walks`, `chats`,
`stops-server`, `stops-core`, `long` and `store`.

After a change to how a start or a stop works, also stop the real program hard
many times, at other moments than usual:

```sh
HARD_STOPS=500 CHANCE=2 cargo test -p nonlinear-server --test cut_off every_start
```

After a change to claims, to how something is saved, or to how `non` and the server talk, also
run the long proofs with the real programs. They take a few minutes:

```sh
cargo test --release -p nonlinear-proof --locked -- --ignored
```

After a change to undo, the trash, labels or moves, also let the random walk go
through more worlds than usual. That takes about two minutes, and seven or more on a busy
Mac. Nearly all of it is waiting for the disk, so if another disk is quieter, give the
tests a folder there with `TMPDIR`:

```sh
PROPTEST_CASES=500 cargo test --release -p nonlinear-core --test undo_walk
```

After a change to chats, do the same with the walk through chats. It takes three to six
minutes for each hundred, by how busy the Mac is:

```sh
PROPTEST_CASES=500 cargo test -p nonlinear-core --test walk nothing_said
```

**The proof of the window** measures with the finished programs what no test can hold: how soon a
big board is there, how late a change shows in ten windows, and what a long day and doing nothing
cost. Run what your change could make worse, on a quiet Mac, and outside a command sandbox. It needs
a build folder with these four in it:

```sh
(cd web && npm ci && npm run e2e:build)
cargo build --release --locked -p nonlinear-server --features pages
cargo build --release --locked -p non
CARGO_TARGET_DIR=target/tries cargo test --release --locked -p nonlinear-app --features trial,pages --test tries --no-run
```

```sh
cd web
node scripts/proof/board.ts 5000               # a minute: the board, and carrying a card
node scripts/proof/start.ts 5000               # a quarter of a minute: the start of the app
node scripts/proof/windows.ts                  # two minutes: ten windows, with --hidden 20 after 20 minutes
node scripts/proof/idle.ts                     # ten minutes: what doing nothing costs
node scripts/proof/screens.ts                  # half a minute: all pages in the widest font and with Tab
node scripts/proof/day.ts --minutes 20         # a day of ten agents, squeezed. Eight hours without --minutes
```

`board.ts` and `screens.ts` show nothing. The others open windows of the app on the screen, with a home and data of their own. With
`--browser` the long day takes the browser of the tests instead. Its own processes grew to 2 GB in a
squeezed day, and those of the app didn't, so that says nothing about our memory.
`docs/notes/stage-1b-results.md` has the numbers to compare with.

If you changed something under `web/`, also run these there. `npm ci` comes first.
`web/.node-version` says which Node.

```sh
npm run check
npm test
npm run licenses
npm run e2e
```

`check` looks at types and style, `licenses` at what we may ship, and `e2e` builds
the page and a server for tests, and opens the page in WebKit. `npx playwright install webkit` gets the WebKit it needs.
Run that again after Playwright gets a new version. WebKit can't start inside a
command sandbox on a Mac, so run `npm run e2e` outside it. Inside, it says nothing
for three minutes and then fails.

For the types alone use `npm run types`. `npx tsc` looks at nothing here, and
says nothing about that.

If you changed something under `online/`, also run these there. `npm ci` comes first.
`online/.node-version` says which Node.

```sh
npm run style
npm run types
npm test
npm run licenses
```

`npm test` starts `workerd` on `127.0.0.1`, so run it outside a command sandbox. It sets
`CLOUDFLARE_CF_FETCH_ENABLED=false` so nothing contacts Cloudflare. `npm run licenses`
uses `web/scripts/licenses.ts` and expects `web/node_modules` installed. To run
`carry-kit` against local `wrangler dev` on this Mac, run `online/test/kit.sh` from the
repository root (outside a command sandbox too). Nothing asks for a Cloudflare account.

The server hands out the page from `web/dist` only if it was built with it:
`npm run build` in `web/` first, then `cargo build -p nonlinear-server --features pages`.
Without that feature the page's address says so. To see the page in a browser, start
`nonlinear-server --window-for-tests` on a test copy. It prints an address with the
window's key behind the `#`, and then one line of JSON for each thing that the Mac would
have been asked for. It asks no AI program and opens no settings of one, unless
`NONLINEAR_PRETENDS` names a folder that stands for the owner's home: small programs of
your own go into `.local/bin` in there, called `claude`, `codex` or `agy`, with a `non`
beside them for the hooks. It refuses your real home folder. If you changed something about the page's files, also run
`cargo test -p nonlinear-server --features pages --test pages`.

## Keys of other services

A key or a sign-in for something outside of Nonlinear is kept by `crates/server/src/safe.rs`, and
nowhere else: in no file, database, log, answer or message.

- `safe_for(&store, &log)` gives the place: the Mac's Keychain for the owner's own data, and memory
  for every other folder. Make one for each database when the server starts, and share it.
  An isolated test can have its own. Only `safe_for` chooses where keys go. A test that starts
  its server twice hands the same `InMemory` to both, or the keys are gone with the first one.
- A key is a `Secret` from the moment it arrives. Hand `open()` straight to whoever needs the
  bytes. What you copy from there isn't overwritten.
- Name an item by a random word that its row keeps, such as `key.` and 16 hex letters. Not by the
  row's number: numbers come again after a backup is put back, and the word of the database stays
  the same. Never take an item for yours because it is there: put first. Other programs may be
  able to read the names, so put no person, address or project into one.
- Each call can take 10 seconds, because the Mac may ask the owner. Use `spawn_blocking`, and
  hold neither the database nor anything else that others wait for.
- Ask for several keys one after another, never at once. And never rely on the order of two calls
  that run at the same time.
- After `NoSafe::Silent` nobody knows whether it was done. Do the same again, or ask with `get`.
  After `NoSafe::NotDone` it certainly wasn't. The words of a `NoSafe` are for the owner: show them
  as they are.
- Never ask the real Keychain in a test, and never run `security`. The one test that does is
  `the_real_keychain`. It is ignored by default, and only the owner runs it by hand.
- A finished app that is tried out with a `HOME` that isn't the account's own keeps its keys in
  memory, and says so in the log. The same if `HOME` is empty or the Mac doesn't say which
  folder the account has.

## The owner's AI programs

- `running.rs` and `running/processes.rs` report commands already running.
  `RunningKind::Command` names a task. Only `crates/wire/src/process.rs` asks
  the Mac's `/bin/ps` for the process tree and start times, so a reused process
  number can't identify the wrong task.

- Only the finished app looks at them. A server knows the places that `Settings::places`
  gives it, and none by itself. `Places::of_this_mac` is the only code that finds the real
  ones, and `crates/app/src/given.rs` the only one to call it. Never call it in a test. With a
  `HOME` that isn't the account's own, it looks at nothing outside of that.
- What such a program prints can have an e-mail address or a part of a key in it. So nothing
  of it leaves `crates/server/src/programs.rs` but one of a few answers and a version. What
  nobody can tell is `Unknown`, never `Plan`.
- `non run` and the server use `take_out_paid` in `crates/wire/src/paid.rs`. They take out what
  is in `PAID`, and point every program at an empty folder for Anthropic profiles. Any of
  them can start Claude Code. It could use a profile before the plan or when the sign-in
  ends, and each request could cost money. Signing in to Claude Code in Terminal uses
  the same empty folder.
  Only `non run --keep-env` keeps what it names. For an account with a folder of its own, take
  out the names of `before_the_folder` too. The server asks through `ask` in `programs.rs`, or
  the program could outlive it.
- The crew points to an account by its name. So whatever renames one or takes one out changes the
  crew in the same step, those who are retired too, and the history of somebody's account has the
  account's number as well: taking something back leads to the account, whatever it is called by
  now. Compare names with `name_key`, never in SQL. A number never comes a second time.
- Giving an agent another account doesn't change the folder of a program that is running.
  A session notes the account it started on (`sessions.account`), and that account can't be
  removed while the run is on it. That doesn't tell us which sign-in the program uses.
- The folder of an account has its sign-in and its old conversations. It is never deleted.
  `crates/server/src/removed.rs` is the only code that takes one away: first the list changes, then
  the program itself signs out in that folder, then the Mac puts it into its Trash. The store
  remembers it until then, and the next start goes on. A usual sign-in only goes out of the list:
  nobody signs out of it, and its folder isn't touched.
- Whoever starts a program in the folder of an account holds `Asked::alone`, or does it in `ask` of
  `accounts.rs`. Otherwise it could write into a folder that has just gone, and make a new one.
- The settings of these programs hold other things of the owner's. Only lines of our own
  ever leave `crates/server/src/hooks.rs`, and nothing is written before the owner has seen
  those lines and said yes. Only `crates/server/src/settings_file.rs` writes there: the program
  can write at the same moment, and nothing of that may be lost.
- Putting our hooks in never moves anybody else's in a list. Taking them out can: those that
  stand behind ours move up. Codex remembers an approval by the place, and quietly doesn't run a
  hook that has moved until the owner approves it again. So `HookChange.moves` says how many
  those are, before the owner says yes.
- The app adds commands only, never the hook with `mcp_tool` that `non hooks show` has too: a Codex
  before 0.148.0 that finds one runs no hook in that file.

## Run and Test

`crates/server/src/code/runs.rs` starts the owner's own commands in a work folder, and
`commands.rs` beside it keeps them. `docs/notes/stage-11-threats.md` says who could try what.

- **Only an answer in the Mac's question writes, changes or starts a command,** each time. Never
  give a call a field for a command or for a yes, and never keep a command in the database: an
  undo, an import or a backup could bring it back.
- What the project's files offer is only an offer. What a command leads to is found in
  `leads.rs` alone, and is kept with the yes. Whoever teaches it another program follows only what is
  sure, and lets everything else end in `Lost`, which the question says each time.
- What is printed stays in memory, and leaves the server only as the plain lines of `Screen`. Draw
  it as text, never as Markdown, and make no links of it.
- It is offered where `has_work_pane` says so, and nowhere else.

## The owner's own models

They belong to no AI account, and another program runs them: Splash, which Nonlinear starts, and
later others. `crates/server/src/talk/engine.rs` says what each has to give. Its own file has only
what is different.

- **Never start the real one,** not even for its version. `crates/server/tests/common/engine.rs`
  stands in its place: a script called `splash` that runs the test program again. With
  `nonlinear-server --window-for-tests` that is a `splash` in `.local/bin` of the folder that
  `NONLINEAR_PRETENDS` names. These tests make socket files, so run them outside a command sandbox:
  `cargo test -p nonlinear-server --test talk_splash --test talk_own`.
- What a page may name is a number, a setting of the server's own list, and the owner's words. A
  file or folder is chosen in the Mac's own window (`MacPick`), for the program whose number goes
  along, and its path stays in the server.
- **Before sending a request to a model at a port on this Mac, check who took the connection.**
  `reach.rs` asks `who.rs` on each connection, even before asking whether the model is ready.
  A socket file in a folder of our own is better, wherever an engine has one.
- **No test listens at an address that other computers can reach,** only at 127.0.0.1 or ::1. The
  Mac's firewall asks the owner otherwise, and the test waits for that.
- What opens something (the internet, a port, a page, a file by its path) and any option that nobody
  has looked at needs `Desk::yes`. What it opens stands there first, with every file, folder,
  address and unknown option whole (`Opens::with`). If that is too much for one question, it isn't
  asked and nothing is changed. Only the line behind it is cut. It has a switch of its own, and the free
  line refuses it. A new option goes into `OPTIONS` in `splash_options.rs`, by the maker's own pages,
  and only one that lets nobody in or out is `Fine`.
- The key is made at each start. It goes in by the environment and is in no line, log, note or
  database. What such a program prints is kept only until it is ready, without the key and with
  every path cut to its last name: after that its lines could be about what somebody wrote.
- Of the owner's environment it gets only the names in `PASSED_ON` in `run.rs`, and beside them its
  key and a `HOME` that we set. Never pass on all of the owner's: a variable there could open what is
  shut.
- **A conversation isn't the program.** Stop, ten quiet minutes and another setting end the first and
  never the second.
- `run.rs` begins and ends such a program, and finds it again after a hard stop by a lock that only
  the program and Nonlinear can hold. Never end a process by a number alone.
- Where a model runs (`RunsWhere`) decides what is said and whether this Mac's memory is asked
  about, and never what the model may do.
- An answer is whole only if its engine said why it ended. `[DONE]` comes after an error, too. Once
  it is over nobody waits for the engine to close the connection.
- No tool is ever sent, also not in the free line of a chat (`free_fields` in `forms.rs`).

## The Mac app

`crates/app` is the program that the owner uses: the server and its window in one. Only
the finished app opens the everyday data folder. Every other build asks for a folder for
tests, and has its own identifier for each, so it runs beside the finished one:

```sh
(cd web && npm ci && npm run build)
cargo build -p nonlinear-app --features pages
HOME="$(mktemp -d)" NONLINEAR_HOME="$(mktemp -d)" NONLINEAR_PORT=0 target/debug/nonlinear-app
```

Keep `HOME` in that line. Without it the app keeps the places of its windows in the owner's
Library.

What a person does with the app is tried out from inside it. If you changed anything in
`crates/app`, run this too, outside a command sandbox. It opens windows for about five
minutes when other work is going on, and it touches nothing of the owner's:

```sh
CARGO_TARGET_DIR=target/tries cargo test -p nonlinear-app --features trial,pages --test tries -- --test-threads=1
```

The tries have a build folder of their own. A build without `trial` takes no orders, so its
window would stand on the screen until somebody closes it. Each try looks at what is there before
it starts it, and refuses anything else.

How long a start takes with 5,000 issues is only measured if you ask for it. Do that after a
change to the start. Add this at the end of the line above:

```sh
--ignored --nocapture how_long_a_start_takes_with_5000_issues
```

A failure also prints what was in front. "Couldn't be tried" is no yes and no no: the Mac
didn't let the app have the keys. CI runs only the tries about what a page can reach, by
their names: if you add or rename one of them, do the same in the job `mac` in
`.github/workflows/ci.yml`. If its Mac opens no window, the job warns and skips the other tries.
The Rust tests can still fail the job.

- `scripts/build-app.sh` builds the finished app and says where it is. Don't start that one:
  it would open the owner's data. `--trial` gives it another identifier, but it still opens the
  everyday folder of whoever `HOME` says. So start it only with `HOME` set to a folder for
  tests.
- The app never begins with an empty database by itself where there was another. `src/start.rs`
  decides that before anything is opened, and `src/note.rs` keeps the note that there was one.
  The design of the safe start says how. If a data folder gets something new that Nonlinear only
  makes once it has a database, add it to the list in `crates/core/src/remains.rs`.
  `crates/server/tests/left.rs` starts a real one and fails until that is done.
- What the owner reads when Nonlinear can't start is in `src/reasons.rs`. A new reason why the core
  refuses a data folder needs a kind in `CantUse` and a page there, with steps for the Finder and
  no command. Such a page is shown when there is no server, so nobody can go back to a backup
  from it yet: `by_hand` there stays the way by hand.
- Every window is made by `build` in `src/windows.rs`, and no page can call the app. It has no
  Tauri commands and no permissions. A page asks the server, and the server asks the app
  through `Desk`. `tests/rules.rs` checks that. When the app needs to know something of a page,
  it runs a script there and reads what that gives back at once, as `src/leaving.rs` does.
- A script in a page could send the window's key to another computer without the page's policy
  being asked. Two walls hold that, both in `src/mac.rs`: a list of what a page may load
  (`LIST`), and four switches of the web view that Apple doesn't document (`SWITCHED_OFF`). If a
  macOS has no such switch, the app's log says so and a try fails: then look for another way
  before you change the try. Only `LinkDNSPrefetchEnabled` may be missing, because the list
  holds that too, as WebKit's source says. No try can see a name being looked up.
- The icons are made by `scripts/make-icons.py` from the drawing in `docs/mockups/icon.py`.
  Change the drawing, not the files.
- `unsafe` is only in `src/mac.rs`, in `src/cut_out.rs`, in `src/notice_center.rs`, and in
  `src/trial.rs`, which is in no finished app.
- Notices on the Mac: `crates/server/src/mac_notices.rs` hands each line of the inbox to the app once,
  by the kinds that the owner chose, and says which are over. It also sets the number on the icon.
  `src/notices.rs` decides whether one comes, `src/words.rs` what it says. It
  stands on a locked screen, so it never says more than what happened and which agent did it, the
  issue and its title.
  Never call `src/notice_center.rs` from a test (what in it only counts or reads may be tested by
  itself), and never start an app of your own to see a real
  notice: the Mac would ask its owner, and a wrong answer stays. The tries have a made-up Mac.
- A new package needs the text of its license. `scripts/build-app.sh` stops if one is missing,
  and says what to do. `crates/app/licenses` keeps the few that come without one.

## The page

The app gives the page two things: the window's key as `window.givenKey`, and the Mac's region as
`window.givenRegion`, such as `US`, `AT` or `419`. Each can be read once after a page has loaded,
and is gone then. So the page's own first script reads both before anything else runs, and keeps
them. No frame gets them, and no other page. `givenRegion` isn't there if the Mac names no region,
and in a browser neither is. Then take `en-US`, and otherwise `en-` with the region behind it. Two
letters or three digits are all that ever comes. A build for tries notes down what the page took,
as `window.keptKey` and `window.keptRegion`, because by then nobody else can get at it.

**Before a window goes, the app asks its page.** At the red button, at ⌘W and at Quit the app
runs a small script in the page (`crates/app/src/leaving.js`). The store answers it: `done`,
`saving` or `needs_you`. A window closes when it says `done`. One that needs somebody stays in
front, as does one still saving after two seconds. If a page says nothing at all twice in a
row within a minute, the window closes on the second try. A second Quit within a minute goes
through in any case: the pages are asked once more, and then put what still isn't saved into
drafts.

Going back to a backup asks every page that can save, including hidden ones, before preparing
the copy and again before stopping the server. Windows looking into a backup don't count.
If anything isn't saved, the windows stay open and can save again. Only a page that stays
silent on a second try within a minute can be passed over. It is asked again before the
server stops, and if it answers, its answer counts. Once the server has stopped, each page is
asked a last time, and a window with something written since then stays beside the new one, whether
going back worked or not. The same goes for the red button while Nonlinear starts.
`crates/app/src/leaving.rs` says what was looked up about this in tao, Tauri and AppKit. A
screen has nothing to do for it.

Nothing that a page saves in `pagehide` gets to the server when the app throws a window away.
That was tried. So nothing may wait for `pagehide` to be saved in the app.

Code in `web/src/` runs in the window, so it can't use anything of Node. If
TypeScript says that it doesn't know `process` or `node:fs` there, find another
way. Don't add Node's types to `web/tsconfig.page.json`.

## Usage and stats

- **Never open the session files of whoever works on this Mac,** not even to look at their
  form. Tests make files up. What is known of the form, and from where, stands at the top of
  `crates/server/src/usage/claude.rs` and `codex.rs`. If a line has another form, it is counted
  as "not understood" and never as a number.
- **Only numbers, days, the names of models and those of runs** get from there into the
  database, a log or an error. An error of `serde_json` has words of the line in it, so none is
  passed on. `crates/server/tests/usage.rs` looks for a word of a made-up conversation in every
  file of the data folder.
- An answer counts once, by the name that the program gave it. So whoever finds a new kind of
  line asks first by which name its answers go, and whether the same ones stand elsewhere too.
- Whoever has them read gives `read_session_files` all of `Source::all` each time. A folder that
  isn't among them is taken for one that no account has any more, and later days don't wait for it.
- What was counted goes by the number of an account and not by its name. So a number is never
  given a second time, also not after an account was removed.
- `Jumps` in `crates/core/src/stats_times.rs` is the one way to leave sleep out of the time that
  somebody had an issue. It goes by the order of the history, because a clock can be wrong.
- A session forgets the name of its run once that has ended. `session_runs` keeps it, and two
  triggers fill that, so nobody has to think of it.
- Whoever looks for `check.pass`, `check.fail` or `issue.stuck` in all of the history names all
  three kinds in one `IN`, in the order that the index `work_events` has them in. Otherwise
  SQLite reads the whole history.

## Packages for the window

- Exact versions only, and `web/package-lock.json` is committed.
- Packages run no programs while they are installed. `web/.npmrc` sees to that.
- What ends up in the page belongs under `dependencies`, everything else under
  `devDependencies`. `web/licenses.json` lists the licenses that may ship, and
  names each tool that has another one. Don't add a license that may ship. Ask
  the owner.
- Our own style sheets don't bring in one of a package with `@import`. Import it
  in a TypeScript file. `url()` and `new URL()` don't take a file of a package with
  `?inline`. `licenses` refuses both, because it can't see what comes in that way.
- A known hole in a package fails the job `holes` in `.github/workflows/ci.yml`. For the window
  and for `online/` that is `npm run holes`, which asks npm's registry. Take a version without the
  hole. If there is none yet and it can't hurt us, let it through by its number, with the reason
  and a day after which it counts again: in `web/known-holes.json` or `online/known-holes.json`
  as `{ "id": "GHSA-…", "reason": "…", "until": "2027-02-28" }`, for Rust in `deny.toml`.
- `licenses` can't see what was copied into `web/` by hand. Look at its license
  yourself. If you copied something into a file of ours, such as numbers from a list, put
  the license into a folder of its own, as in `web/unicode/LICENSE.txt`, and name it like
  that in a comment beside what you copied. The app's page "Licenses" goes by that comment.
- There are two TypeScripts. `@typescript/native` is version 7 and checks the
  types. `typescript` is version 6, because `typescript-eslint` can't work with 7
  yet. Take version 6 out when it can.

## The types of the window

What the server and the window say to each other is written down once, in
`crates/wire/`. The window has the same in TypeScript, in `web/src/wire/`, one file
for each type. Those files are made. Never change one by hand.

- When the window needs another type, put this line between its `derive` and its
  name. Every type inside it needs the line too, and the compiler says which.

  ```rust
  #[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
  ```

- After every change in `crates/wire/` run this, and commit what it changed in
  `web/src/wire/`. Run it after a merge that changed something there, too. GitHub also
  runs it, and fails if anything changes.

  ```sh
  cargo test -p nonlinear-wire --features types
  ```

- When a type goes, or gets another name, its old file stays. A test says which one
  to take out. After a merge conflict in there, take either side and run it again.
- Every number is a `number`, which is exact up to 2 to the power of 53. Send what
  could be bigger as text.

## What is behind the screens

Everything goes to the server and comes from it through `web/src/store/`. A screen never
calls the server itself: `check` refuses `fetch` and its like anywhere else, and the browser's
storage everywhere. Only `screens/new/notes.ts` (issues and
projects that are being filed), `screens/files/noted.ts` (files on their way) and
`screens/issue/after-load.ts` (words that were sent from the page of an issue) use
`sessionStorage`, because after a reload nobody else knows what was going on: each is a note for
this window alone, and nothing that somebody
wrote is kept only there. The parts of a screen get all they need as props, and what puts a screen
together takes it from the hooks here. `const store = useStore()` gives the functions. They
stay the same, so they can go into a list of dependencies.

**What is there** is current by itself.

- `useRows`: every open issue and what was finished in the last 14 days, by team and number,
  with what was changed here a moment ago already in it. An issue that didn't change is the
  same object as before, so a `memo` row isn't drawn again. Filter and sort with `useMemo`.
  ```tsx
  const rows = useRows({ team: 'TST' })
  ```
- `useRow`: one of them. `undefined` if it isn't among those.
  ```tsx
  const row = useRow('TST-14')
  ```
- `useIssue`: one issue with comments. It follows moves, linked issues even after restore,
  names and proof rules. `isGone`: in the trash or never there.
  ```tsx
  const { issue, isGone, problem } = useIssue('TST-14')
  ```
- `useAnswer`: only calls marked `looks` in `calls.ts`. Say what it goes by, and it is asked again when
  that changes: `issues`, `parts`, or `anyIssue: true` for a list in which any could come up.
  One of the three has to be there. A page of what was finished long ago also says of which time
  it is, with `finished`: so an issue that comes back into it is seen, and no other asks for it. Until the first answer `answer` is `undefined`. `problem` is
  a sentence. After a temporary fault the last answer stays beside it while the store tries again.
  ```tsx
  const { answer: asks, problem } = useAnswer('ask_list', { parts: ['asks'] })
  const { answer: lines } = useAnswer({ window: { history: { by: 'everyone', issue: id, before: null, limit: 50 } } }, { issues: [id] })
  ```
- `useBasics`: teams with their statuses, projects, labels, crew, and which copy this is.
  ```tsx
  const { teams, copy } = useBasics()
  ```

**To change something.** Each of these gives a promise. It is kept once the server has it,
however long the server is away. If the server says no, it breaks with a `Refused`, whose
`message` is the server's own sentence, made to be shown.

- `edit`: for what somebody picks: a priority, a status, an owner. It shows the new values at
  once, also in `useBasics`, and takes them back if they are refused. `from` is what was shown
  when they picked.
  Several edits in one call are made together or not at all. It gives the numbers of the events
  that can be taken back. **For words that somebody types, use `useField`, never `edit`.**
  ```tsx
  await store.edit([{ what: { issue: 'TST-14' }, changes: [{ field: 'priority', from: 2, to: 1 }] }])
  ```
- `place`: a card that was dragged. It shows there at once. `had` is who had the issue when it
  was picked up, or `null`: the server ends no claim that nobody was shown, and the window asks then.
  ```tsx
  await store.place({ id: 'TST-14', from: 3, status: 4, after: 'TST-9', had: { crew: 'agent-a', since } })
  ```
- `call`: anything else. One call is never done twice, however often the connection breaks.
  After seven days a repeat gives a `Refused` with `detail.done` and when it was done.
  What opens something on the Mac is asked once only.
  ```tsx
  const number = await store.call({ comment: { id: 'TST-14', body } })
  ```
- `useSend`: for forms and buttons. The callback runs once saved, even after the form goes.
  It gets `undefined` if the answer expired. `forget` cancels after a no. Call `changed` when
  something else is written or ticked: the no goes, but not if it may have been done. A second `send` does
  nothing while saving. After a fault the same call keeps its number. If it changed, show
  `refused` before sending again. Two `call`s are two things.
  ```tsx
  const { send, isSaving, refused, forget } = useSend()
  send({ owner: { add_crew: agent } }, close)
  ```
- `sendFile` and `fetchFile`: a file, and how far it is. With `first` only so many bytes come, and
  `isWhole` says whether that was all.
  ```tsx
  const { sha } = await store.sendFile(file, { onProgress })
  await store.call({ attach: { issue: 'TST-14', name: file.name, sha } })
  const { blob, isWhole } = await store.fetchFile(sha, { first: 1024 * 1024 })
  ```
- `usePref`: a choice of the owner's, kept in the database. It counts only if it is of the same
  kind as the fallback: a text, a number, a list. Else a third argument says what it has to be.
  ```tsx
  const [height, setHeight] = usePref('list.height', 'usual')
  ```

**What somebody types.** Nothing of it may be lost without a word, and nothing that somebody
else wrote meanwhile may be written over without a question.

- `useField`: a field of something that is there, such as a title or a description. Give it what
  the server says is there, at every draw, **and draw the field only once that is there:** the
  store notes what the field showed at the first letter, and the edit expects to find that. So
  a screen never names `from` for words. What is written is a draft until the server has it,
  even after a restart. Leaving the field saves only the last words typed here, even after
  a move. It skips others’ drafts and those held for other data. Enter saves what it shows.
  ```tsx
  const { value, onChange, saveTyped, saveShown, reset } = useField({ issue: id }, 'title', row.title)
  const onKeyDown = ({ key }: React.KeyboardEvent) => {
    if (key === 'Enter') saveShown()
    if (key === 'Escape') reset()
  }
  <Field label="Title" value={value} onChange={onChange} onBlur={saveTyped} onKeyDown={onKeyDown} />
  ```
- `useDrafts`: texts for something that isn't there yet, such as a comment, by a name for each
  place. Never the name of a field of the same thing: `title` is that field's own draft. Give
  `write` each letter. It is saved half a second after the last one, and at once when somebody
  turns away. `states` says whether the server has each: `saved`, `saving`, or `only_here` with
  a sentence to show.
  ```tsx
  const { drafts, states, write, putAway, throwAway } = useDrafts('TST-14')
  write('comment', text)
  ```
  **After a send, put the draft away with the text that was sent.** It stays if somebody has
  written on since; in a comment only what follows the sent words does. A rule is one sentence, so whoever
  goes on with it keeps all of it. Until the server has it the words are still in the field, so
  the button waits, or a second press makes a second comment. It waits by the field (`isOnItsWay`
  in `parts/on-its-way.ts`), whatever is written there by then. `throwAway` is only for "Cancel". What was
  refused stands in `refused`, and only this screen says it: `<NotSaved />` leaves it out.
  ```tsx
  const { send, isSaving, refused } = useSend()
  <Button isPending={isSaving} onPress={() => send({ comment: { id, body } }, () => putAway('comment', body))}>Comment</Button>
  <p role="alert">{refused}</p>
  ```
  A draft goes with its issue to another team, and a screen with the old ID still gets it.
- `useAllDrafts`: every draft there is, the one that was saved last first.
  `at` is `null` until the server has those exact words and their starting text.
  ```tsx
  const drafts = useAllDrafts() // [{ about: 'TST-14', name: 'comment', from: '', text, at }]
  ```
- **Else a screen needs to do nothing when something isn't saved.** `<NotSaved />` is once in the
  window, inside `Toasts`. It says a short value that was refused, with the server's
  sentence, until somebody closes that. It asks which of two values stays, and shows what is
  there at that moment. As long as anything else isn't saved, or has no answer after 5 seconds,
  a bar at the bottom says so, with a list of all of it. So an `edit` can end in
  `.catch(() => {})`, with a word in it that says so. A dialog ends above the bar by itself. A
  list that reaches the edge of the window has to leave room: `--stays-below` is how high it is.
- `useUnsavedHere`: for a screen that shows all of this by itself for one thing. `<NotSaved />`
  leaves those out as long as the screen is there. **So show every one of them, not only the
  first,** or it is said nowhere. A change has a `state`, `says` in one sentence, `again()`, and
  if it says `canDrop` a `drop()`, which gives back an undo. Show the sentence it returns if a
  newer choice keeps it from going back. `needsYou`: it doesn't go by itself.
  ```tsx
  const unsaved = useUnsavedHere({ issue: 'TST-14' })
  ```
  If somebody else changed the field first it is `changed`, and `both.mine` is the owner's
  value. **Of an issue `both.now` is from the moment of the refusal and can be old. Show what the
  server has now** (`store.said(op)` of what `useIssue` asks, `store.valueNow`), **and hand it on:**
  `answer('mine', shown)`, `answer('theirs', shown)`, or for two texts `answer('both', shown)`:
  what is there, and mine below it. The edit expects to find what was shown. With `theirs` the
  owner's text is put away, and `<NotSaved />` says so, with an Undo.
- `useUnsaved`: the same, of one thing or of all, only to know. `<NotSaved />` still shows them.
- What the window says by itself about all this is in `web/src/store/words.ts`. Put a new
  sentence there.

**When Nonlinear doesn't answer.**

- `useNotNow`: why nothing can be changed at the moment, for `off`. `undefined` if it can.
  ```tsx
  <Button off={useNotNow()} onPress={save}>Save</Button>
  ```
- `useWhichData`, and `store.whichData()`: another number once the owner has gone back to a backup.
  The number of an event means something else there. So whoever keeps one for later, as an "Undo"
  does, keeps this number beside it, and sends nothing if it is another one by then.
- `useStanding`: `here`, `away` with the time of what is on the screen, or `over`: Nonlinear was
  started again, and this window can never save anything more. `store.tryNow()` is for "Try now".
  ```tsx
  const standing = useStanding()
  if (standing.is === 'away') return <Bar since={standing.asOf} />
  ```

**To test a screen,** take `test` from `web/tests/nonlinear.ts` instead of Playwright's. Each
test gets a real server with data of its own, and a window opens as in the app. That takes
about a third of a second: the data is a copy of a finished folder, which is made once a minute
at most, with its first backup. Nothing there waits for the disk. Until the window has its frame, a screen stands in `Dev` of
`web/src/dev/main.tsx`, which calls `useChosenLook()` for the looks, and `shows: 'dev'` opens it.

```ts
import { expect, expectRefusalIsSaid, expectWellMade, looks, picture, test } from './nonlinear.ts'
test.use({ issues: 40 }) // from the core's bench, 5 at least. Without it: the team TST, agent-a, agent-b
test('an agent takes an issue', async ({ nonlinear, openWindow }, testInfo) => {
  const page = await openWindow({ shows: 'dev', size: 'least', colorScheme: 'dark' })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id: 'TST-14', anyway: false, with: [] } })
  await picture(page, testInfo.outputPath('taken.png'))
})
```

**Whatever a window writes into its console fails the test,** and so does an error in it.
The pages are built as they ship, so React's own warnings are never there: an empty console
says less than it seems.

- If the server says no or is gone in a test (`nonlinear.kill()`, `stop()`, `startAgain()`,
  also with what `copyData()` gave: a backup), open the window with `mayComplain: true`. Only
  the browser's own lines for an answer that is a no, and for a request that failed, pass then.
- What a test causes itself, such as an answer that it cuts off, it names:
  `causes: [/^info: Web Inspector blocked /]`.
- **A picture is taken with `picture(page, path)`, never with `page.screenshot()`.** It asks
  first that the window said nothing, and leaves out the line that WebKit writes for the
  picture.

Each screen is looked at in the three `looks`: a light and a dark one, and Lexend in the smallest
window. `expectWellMade` finds what keeps somebody out, words that are cut off or stand outside
of the window, a field whose text has no room, and what is too small to be pressed. It doesn't
find a single letter that is hard to read. What somebody hears who can't see it goes into
`toMatchAriaSnapshot`.

**Try each thing that a screen can change with `expectRefusalIsSaid`.** It has the server say no
to the next change, and looks for the sentence in the window. The function does in the screen
what changes something.

```ts
await expectRefusalIsSaid(page, () => page.getByRole('button', { name: 'Urgent' }).click())
```

```ts
for (const { name, ...look } of looks) {
  test(`the list: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ shows: 'dev', ...look })
    await expect(page.getByRole('row').first()).toBeVisible()
    await expectWellMade(page)
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - main:
        - heading "All issues" [level=1]
    `)
  })
}
```

`npm run e2e` builds all of it. After a change, build again what you changed: `npm run build`
for the page and then `npm run test-copy`, because the page is inside the server. One run may
take ten minutes at most, and all the tests take longer on a busy Mac. So run them in two
halves: `npm run e2e -- --shard=1/2`, then `npx playwright test --shard=2/2`. For the store alone, without a browser,
`web/src/store/listed.ts` answers by a list and does what goes wrong.

A new kind of call needs a line in `web/src/store/calls.ts`: what it answers, and whether it may
be sent again when its answer got lost. It doesn't compile without one.
If the server asks somebody else for the answer, such as another program, GitHub, the Mac or a
disk, it also goes into `askOthers` there. Then nothing else in the window waits for it.

**After a change to the store,** also run the random courses by hand. They break it in ways that
nobody writes a test for: answers that come late or get lost, a server that comes back with a
backup, windows that close. No rule may break. `npm test` runs a few of them with seeds that
stay the same.

```sh
node scripts/random/run.ts --seeds 1-3000 --steps 150
node scripts/random/run.ts --seed 993 --steps 150 --small   # the smallest course that still breaks
node scripts/random/run.ts --tally --no-backups --no-new-keys   # how often a window takes the same data for other data
```

Its first lines name the other kinds of run. If you change `scripts/random/course.ts`, say in
the pull request what changed in it: a rule that was loosened looks the same as a mend.

## Putting a screen into the window

`web/src/screens/all.ts` lists every screen: its address, name, place in the sidebar and key.
A line without `screen` isn't built yet, and has no entry, no key and no address. So a screen
is put in by its `screen` on that line, and its import. `./shell/screen.ts` says what each word
means.

```ts
{ address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting', screen: Waiting },
```

That is all that has to be written: no test asks for a list without screens. Then:

1. `npx vitest run src/screens/shell`: `faults` says in a sentence what is wrong with a line. An
   entry needs a name that is no function. The window itself leads to the lines with `is`: the
   settings of a team, "Add a team" and "Add a project" show as soon as those have a screen.
2. If an address or `pages` changed: `MAKE_ADDRESSES=1 npx vitest run src/screens/shell/screen.test.ts`,
   and commit `addresses.txt`. Then the tests of the server that read it:
   `cargo test -p nonlinear-server --features pages --lib -- pages_tests window_tests`.
3. `npm run e2e -- tests/shell.spec.ts`, and a browser test of the screen's own.

What the window does for a screen, and what the screen does itself:

- The screen gets what its address names, looked up: `function Issues({ team, page }: ScreenProps)`.
  What isn't there never reaches it: the window says so. One that is `over` another gets `close`.
- It begins with an `<h1>`: `PageHead` from `web/src/parts/`, or its own. `<main>`, the window's
  title, the focus after a change and the frame around an error are the window's.
- **Settings screens** have `settings: true` in `web/src/screens/all.ts`: their pages stand in the
  left list instead of top tabs, and each page shows its own name in `PageHead`. Keep the page
  names and searchable words beside the pages (`settings-search.ts`), put `data-setting` on
  any control whose label can change, and mark a page that loads late with `aria-busy="true"`
  (or `isLoading` on `CrewScreen`) until its content or an error is shown.
  Who is on shift goes by the clock alone. The left list asks for the crew each minute, for
  itself and for the page beside it.
- Addresses come from `addressOf('/issue/:issue', { issue: id })`.
- **A choice that belongs to the address:** `useChoice('view', 'board', ['board', 'list'])` from
  `./shell/router.tsx`. Only that file knows the router: `check` refuses it anywhere else.
- **Going back to where one was:** give a list that scrolls a `data-place="issues"`, on the element
  that scrolls itself, and with a name of its own for each list or column. The window
  keeps how far it was scrolled and which line (`data-key`) had the focus, also if the lines come
  later: it goes there once the list is long enough. Anything else:
  `const [folded, setFolded] = useKept('folded', [])` from `./shell/around.ts`.
- **Keys:** only those of `web/src/keys.ts`, through `useScreenKeys(where, act)`. Backspace, ⌘[,
  ⌘] and ⌘Z for a message are the window's, and so is the letter after G. A letter never
  changes a `Picker` that is closed. On a screen that stands alone no key leads away. **The number
  beside an entry** is its `useCount`.
- **A look at an issue** with Space, from `web/src/screens/issues/look.tsx`: the list, the board and
  "My issues" have it. `Issues` takes `looks={LiveLook}`, and another list takes `useLooking`,
  `LookPanel` and `LookSaid`, as `mine.tsx` does. The focus stays on the row, so every key there is for the issue that
  shows. Never make a `Popup` of it: that takes the focus, and no shortcut counts while one is open.
  It stays open beside or below the guide, a menu and a question.
- **A card moves by keyboard** for as long as ⌥ is held, and is put down when that is let go. So a way
  over three columns is one change, and only the last column asks about a claim. Where a card can't
  go, a message says why (`whyNoMove`, `orderWhy`).
- Try it with `openWindow({ shows: 'shell' })`: made-up screens, in `./shell/made-up/`.

**Where the real data comes in.** Each folder of screens has a `screen.tsx`, such as
`web/src/screens/issues/screen.tsx`, and that is what `all.ts` brings in: one component for each
line. It takes `ScreenProps`, reads with the hooks of the store, and gives the built component its
props. The built component asks for nothing by itself, so the gallery can still show it with
made-up data. `web/tests/real.spec.ts` tries the real ones, in the window, on a real server.

- **A way to a screen that isn't built yet** shows nowhere: `useIsBuilt()('/new')` says whether it
  is, and the prop for it is optional. It comes by itself once that line has its screen. If the link
  leads to one page of a screen, name that too: `isBuilt('/settings/:page?', 'backups')`.
- **After a change:** `useUndoing()` from `./shell/undoing.tsx`. `changed(text, events, issues, note)`
  says it with an "Undo", for whatever doesn't show where it was pressed. `undo(event, together)` is for a
  line of the history, and asks first if it takes back more than that line says.
  `noted(events, issues, text)` is for a change that shows by itself: ⌘Z takes it back too. `text`
  says what was changed if it is no issue. Settings and the shared brain take `useNotedEdit` and
  `useNotedField` from `./shell/noted.ts` instead of the store's, which do that. Give
  `sent(answer)` each of these calls at once, so that ⌘Z waits for it and doesn't take back the
  change before. A form does that with `useSend(undoing.sent)`. ⌘Z takes back the changes of this
  window first, and once there are none left, the owner's last one in the history. The command menu
  names which one that is, and asks about it with `undoLast(here, true)`. `./shell/tells.test.ts`
  finds a change that a screen sends and tells nobody of, if the core can take it back.
- **For calls in `eventBeside`** the server returns the event of the request in `undo_event` beside the usual answer. The store tells ⌘Z, including on retries. Never use an item number as an event.
- **After what can't be taken back**, such as adding an account, no screen has to tell anybody: the
  store does. ⌘Z says once that it can't, and leaves the change before it alone.
  `./shell/way-back.ts` has the words for each call. A new call doesn't compile until it stands
  there, and a test compares the list with the core's own. "Put it in the trash instead" stands
  there only if a page of this window can do that.
- **An issue that goes to another team** gets another ID and is the same issue. Its screen goes on,
  with the field that somebody types in. So a `key` for an issue is `useSameIssue(id)` and never the
  ID, and what you note about an issue goes by `store.calledNow(id)`. A screen gets the new ID as a
  prop, and what it asks for is asked for anew: keep the last answer until the next one is there.
- **How far a change is, right where it was made:** the page of an issue notes what it sends by the
  place that it was written in, with `useSendsFrom(issue)` from `./issue/sent.ts`, and `savingOf`
  says it there. `<NotSaved />` leaves those out while the page is there. If somebody else changed
  the same first, the window asks, and the page says nothing.
- **Changes that wait for each other** outside of the store's line, such as those of "Done means",
  go into `store.keepsBeside()`: only then the window stays open for them, and a no that comes after
  the page was left is said.
- **Files** go through `useIssueFiles`, `useFileVersions` or `useSending` in `./files/live.ts`, one
  queue for the whole window. The store counts one that was refused as not saved. It is said once: by
  the page that shows it, by a message, or in the list of what isn't saved.
- **Before the trash:** `<TrashQuestion>` from `./issues/trash-question.tsx`, wherever a claim can end
  by it.
- **"Done means"** goes through `changeMeans` in `./issue/means-changes.ts`: one line after the
  other, made from the lines as they are then. Never send the list as the page shows it.
- **A long list that is read in parts** goes through `inParts` from `web/src/store/in-parts.ts`, as the
  history and the Inbox do.
- **Long lists, everywhere the same** *(the owner, on 31 December 2026)*. Nobody meets a wall of lines, and
  nobody misses a line without knowing it:
  - *A list inside something else* (a small window, a card, a group on a settings page, a section of the
    sidebar) shows its first few and then "Show 15 more", with the number. First come those that
    need the owner, then those that were changed or are in use, then the others in their usual order.
    It opens in place, 100 more at most with each press, and "Show fewer" closes it. An opened list scrolls
    inside its frame: head and foot stay, and a small window is never higher than the window it is in.
  - *A list that is the page itself* (all issues, Inbox, Docs, History) has no such button. It scrolls,
    gets the next part by itself before somebody arrives there, and says at its head how many there are.
    No page numbers: with them one has to know on which page something is.
  - *A picker or a menu* scrolls. With more than twelve entries it has a field to find one, and that looks
    through all of them, also those that aren't loaded.
  - *What is cut says so,* with how many there are and a way to all of them. "The first 1,000" without a way
    to the others isn't enough. A line that needs somebody, is chosen or has an error never hides behind
    "Show more".
  - *The server and `non`* answer a list that can grow in parts, and say how many there are in all.
- **A bar with buttons at the bottom:** `useBelowToasts(ref)`, or messages lie on top of it.
- **To copy a text that has to be asked for:** `copyLater` from `web/src/screens/copying.ts`. WebKit
  lets a page write to the clipboard only in the moment of the press.
- **To put issues in another team:** `<MovingTeam rows={…} onClose={…} />` from `./team/moving.tsx`.

## A guided way

Whatever gets connected has one part that leads there: `web/src/walk/`, `<Walk>` for the way itself,
`<ConnectHere>` where something is missing, and `<TakeAway>`. Its words are data, in
`crates/wire/src/walk.rs`, which says how they are written. `gallery.html?only=walk` shows all of it.
A walk opens on the Mac only, for now: on a phone there is no room for its steps yet.

- **A secret is never in the page.** Where a step asks for one, the app draws its own box, and the page
  gets one of four words about it. Give it nothing else, not even how long it is.
- **Green is only what was really looked at.** What the person says is gray. Whoever keeps the answers
  takes back what was checked with an older one: the two rules are at `Answers` in `props.ts`.
- **What a company sends** goes into `theirs`, whole, or comes through `named_there` if it is a name in
  a sentence of ours. Never put it into a text of ours in another way.

## The look of the window

- The parts that every screen is made of are in `web/src/parts/`, the icons, marks
  and portraits in `web/src/icons/`. Look there before you make one. `npm run
  gallery` shows them all, in every theme and font.
- Name a color or a font by its job: `var(--mut)`, `var(--font-head)`. The colors are
  in `web/src/theme/themes.css`, the fonts in `web/src/theme/fonts.css`. `check`
  refuses any other way.
- **How the window looks is one value,** `Look` in `crates/wire/src/looks.rs`: the preference `look`,
  kept with `set_look`, which checks it and can be taken back. `ChosenLook` around the window wears
  it (`web/src/screens/appearance/`), so read it with `useChosenLook()` and never by its parts. What
  a page only tries on goes through `useTryOn()`.
- The server writes the owner's theme, font, icons and row height into `<html>`, and their own
  colors into `/assets/look.css`, so that no other colors flash up first. It writes only names that
  it knows. So a new theme, font or icon set goes into `crates/server/src/look.rs` too, and a test
  says so if you forget it. The colors that are worked out come from the window, in `Look::paint`:
  the server can't work them out.
- **A font of the owner's own** is `own-12` to the page and never its own name. `web/src/theme/own-fonts.ts`
  loads it from bytes, because no style sheet can send the window's key.
- What has to be readable on what is one list, `web/src/theme/rules.ts`. The tests of the
  themes go by it, and so does what mends a person's own colors. If you put words or marks on a
  ground where none stood before, or mix two colors, add a rule there. Otherwise nobody
  notices when they can't be read in another theme.
- For something to press or to write in, take one of the parts. WebKit's Tab key
  passes by a plain `<button>` and `<a>`. `check` refuses those too.
- Put a new part into the gallery, `web/src/gallery/`. The tests in
  `web/tests/look.spec.ts` go over all that is there: contrast in every theme, the
  Tab key, and the size of what can be pressed.
- **An icon** is drawn once, in `web/src/icons/icons.ts`, and `ink.tsx` inks it in three sets:
  Pencil, Stamp and Yarn. So write a new one in its layers: closed shapes in `body`, marks
  inside of them in `det`, open lines in `line`. A shape that lies over another goes into
  `over`, and what Stamp's thick line would close gets an `inStamp`. Then look at it in
  `gallery.html?only=icons`:
  every icon in every set, at three sizes and on every ground. `icons=stamp` in the address
  puts a set on any page of the gallery. What must look the same in every set, as a status
  does, stands in `<IconsProvider set="pencil">`.
- A font file stays as its maker released it. `web/fonts/README.md` says where each
  one is from.

When you build a screen:

- **Off:** what would change something while the server is away gets
  `off="Not while Nonlinear doesn’t answer"`. It can still be reached, says why, and
  does nothing. If it is open, it closes. A `Popup` with a `Field` in it stays instead,
  and every button in it is off by itself. A day to pick closes. **A field is never off for that reason:** what is
  written can still be written, only saving waits, and `Field` says so below the words. Give it
  the same `off` as its button, with `whileAway(off)` from `web/src/parts/away.ts` if other
  reasons don't concern it. What only opens a field stays on: `<StillWrites>` around it, or
  `offToWrite(off)`. In a menu without a button, on a card, each
  line needs `off` of its own. `isDisabled` is only for a button that waits for a field
  here. If it turns itself off, as "Send" does when the field is empty again, it loses
  the focus: give that to the field.
- **On a card or a row:** a menu, a question or a small window that a key opens takes
  `anchor` and `isOpen`. For a status or an owner that is a `Menu` with a
  `MenuSection`, because a `Picker` always shows its button. Agents go on working
  meanwhile. If the card goes, `onClose` or `onOpenChange` tells you, and `returnTo`
  says who has the focus then. If it only goes out of sight, below the edge of its list for
  example, that is the same: nobody may change what isn't seen. A small window in which
  somebody has written something is the exception. It stays, and its card comes back into
  sight. For that take the `line` of `useLines` as its `anchor`. A day to pick stays in the
  same way. Where a card can also go behind something like "3 more", the `anchor` is one of
  your own that knows where it is then, as `datingOn` in
  `web/src/screens/calendar/calendar.tsx`. Without `returnTo` the
  page has the focus: its `<main>` needs `tabIndex={-1}`. A question names its issue. Its
  `onClose` says that it is closed, not that nobody answered. Menus and questions stand beside
  the list, one for all its rows, and not in each row: one that goes away with its row
  looks as if it had closed by itself.
- **No letter is lost:** `web/src/parts/letters.ts` hands each `input` event of a field on to the
  page as one piece. Otherwise an answer that comes in the middle of a letter is drawn first, and
  the letter is gone. So nothing else may listen to `input` on the window before it, and such an
  event has `isTrusted` as `false`. `web/tests/no-letter-lost.spec.ts` tries it field by field.
- **The keys of a card or a row:** what is typed in something that hangs on it comes to
  its `onKeyDown` as well. So that begins with
  `if (!event.currentTarget.contains(event.target as Node)) return`. A key that opens
  something calls `preventDefault`, or its letter is written into the line to search
  with. A list of React Aria on a page gets `{...lettersAreShortcuts}` from
  `web/src/parts/lines.ts`, or it takes C and all the others for itself. A closed `Picker` does
  take letters: they open its list at the match, and change nothing.
- **Agents change the lists while somebody uses the keyboard in them.** So the focus can
  stand on another line than a moment ago, and the next key would change an issue that
  nobody meant. One rule holds that: **a key that does something does nothing if the focus
  came to this line less than 0.4 seconds ago, and somebody else changed the lists that
  this is about less than 0.4 seconds before it came, or since.** Whoever has had the
  focus on a line for longer has seen it, and every key goes through. `useLines` from
  `web/src/parts/lines.ts` asks the rule when a key is pressed, for every list and every
  board: give it what shows now, and nothing that is folded or filtered away. The rule
  itself is `isUnseen` in `web/src/parts/seen.ts`. Don't add a way of your own for one
  kind of arrival.
  - *Came:* in any way. An arrow, Tab, Esc from a search or from a bar, the list itself
    handing the focus on when a line goes. An arrow counts as coming anew also if it leads
    nowhere. Only the line that had the focus and gets it back didn't come: a card that an
    agent moved, or the way back from a menu. And a line that was pressed with the pointer
    was seen.
  - *The lists that this is about:* the one that the focus left, the one that it came to,
    and those between them. From outside the lists, all of them.
  - *Changed:* a line came, went or has another place. A board also says what each card
    shows that can make it higher (`looks`), because the arrows to the left and right lead
    to the card at the same height. No times and no signs of life. What was changed here
    doesn't count: the `isOwn` that a screen gives has to say yes also for what a filter,
    a fold or a search from here took out of sight or brought.
  - Once a key was held back, what follows is held back too, until there is a pause of 0.4
    seconds.
  - **These always go through:** the arrows, Home, End and the page keys inside a list, and on a
    button with `data-more` that is a line itself, such as "3 more" on a day of the calendar;
    with Shift too, but not with ⌥, which moves a bar of the timeline or a card; Tab and Esc; keys with ⌘ or
    Control; Shift, Alt and Caps Lock by themselves; a key that an input method takes; and what is
    typed into a field. Enter in a field of one line is the
    exception: it chooses a line of a menu, or leads to a card, so it waits. `keepBack`
    in `web/src/parts/hanging.ts` is the one place that says which keys these are.
  - A screen that leads to a line by something of its own, as the first hit of a search
    or a column that opens, calls `focusOn` of `useLines`.
  - `web/tests/ways.spec.ts` tries every way to come to a line, with an agent's change a
    moment before. As it is usually run, it tries each way once, in a minute. After a
    change to `web/src/parts/lines.ts`, `seen.ts`, `chosen.ts`, `hanging.ts` or to a menu,
    run all of it, every way with every kind of change. That takes five minutes of one
    worker: `WAYS=all npx playwright test tests/ways.spec.ts`.
  - What a key means can also change without the focus going anywhere. While several are
    chosen, a key is for those, and when the last of them goes by itself it would be for
    the line with the focus. So a screen with a bar for several keeps what is chosen in
    `useChosen` from `web/src/parts/chosen.ts`, which gets the same lines, lets go of what
    can't be seen, and rests the keys then.
- **While somebody types,** a menu or a small window can close by itself. After that the
  keys that do something rest until there is a pause of 0.4 seconds, or the rest of a
  word would change the next card. The same keys go through as above. They don't rest if
  an answer inside of it took its card away in the same moment: a press with the pointer,
  or Enter or Space on a button. A letter is never an answer. The parts see to all of
  that. A screen only calls `restKeys` from `web/src/parts/hanging.ts` itself, where it
  closes or takes away something of its own while somebody may be typing and none of the
  hooks below is on it. A key that goes along the lines of a list changes nothing, and
  whoever goes through a list while agents work would lose keys all the time. But the
  pause begins again with it, as with a key that is held back.
- **A press on what has just come up** comes by itself, for everything that takes a
  press: what came to lie under a pointer that hasn't moved takes no press until the pointer
  has moved by 10 pixels or 1.5 seconds have gone by, and the second half of a double press
  does nothing, wherever it lands. The keyboard and VoiceOver are never held back. What was
  pressed shows a press that was held back for a moment, with the ring that the focus has.
  `web/src/parts/press.ts` says how. Seven things are left to you:
  - A button that is meant to be pressed again and again, such as "Show 20 more", gets
    `again`.
  - A button with a number that changes by itself is another thing with each number, and
    takes no press right after it changed. That is right for "Stop run 3", which becomes
    "Stop run 4". A button that does the same whatever its number says, such as "Stuck 3"
    that shows only what is stuck, gets `again`. A link needs nothing: it is the same link
    as long as it leads to the same place.
  - The guard knows buttons, links, lines of lists and menus, tabs, boxes to tick, and the
    ground around a dialog. Anything else of your own that does something when it is
    pressed gets `data-takes-press`, or it has no guard.
  - What takes the place of something else is new on the page: a step of several gets
    `key={step}`, and a line of a list gets its `key` and the same as `data-key`. Where the
    same buttons stay and mean something else now, call `restPresses()` at that moment.
  - Where you draw the ring of the focus inside of something, as a row of a list does
    (`outline-offset` below zero), name `[data-press-held]` in the same rule, beside
    `[data-focus-visible]`. Else the ring of a held press stands outside and is cut off.
  - Show what a pointer brings up, such as the buttons of a row, with `opacity`. Then it is
    there all the time, and Tab gets to it.
  - In a test, a press at the same place again is held back like a hand's, also if the
    test's own scrolling brought something there. Move the pointer first with
    `page.mouse.move`, or let `page.clock.runFor(1500)` go by. Every press that was held
    back is printed, so look for "A press was held back". `pointAt`, `press` and `twice` in
    `web/tests/gallery.ts` press as a hand does.
- **Dragging:** `useDragging` and `useTaking` in `web/src/screens/calendar/day.tsx` show how. Three
  things are easy to miss. The first press after a drag comes without its `pointerdown` in WebKit, so
  whatever can be dragged imports `web/src/parts/after-drag.ts`. A list of React Aria that takes
  something chooses it, and there is no way to say no to that, so the place that takes it is a
  `useDrop`. And while something is picked up by the keyboard, nobody else hears where the focus is, so
  the screen gives it to the issue afterwards. What was dragged is compared with how it is when it is
  let go: if an agent finished it meanwhile, it is named, and nothing moves. Something of another window
  can come down too, so the ID that comes down has to be that of what was taken.
  If the line that the keyboard holds goes, React Aria tells of an end, but keeps every key and locks
  the page until Esc. `useDragging` ends that, and the screen says why nothing moved.
- **Keys that an input method takes,** such as the Enter that takes a Japanese word,
  never reach a part or a screen. There is nothing to do. Only what listens at the window
  before everything else asks `isComposing(event)` from `web/src/parts/composing.ts`.
- **Another thing in the same place:** a page that shows one issue, project or agent gives
  its inside `key={issue.id}` itself. Nothing is ever carried over to another one: not an
  open field, not a question, not what was typed.
- **What somebody writes** is a draft until the server has it. `web/src/parts/drafts.ts`
  has the types that `useDrafts` and `useSend` of the store give, so hand those on as they
  are. For the field of something new, such as a comment: `value={textOf(writing, name)}`
  and `onChange={(text) => writing.write(name, text)}`. For a field of something that is
  there, such as a title, the store has `useField`. A draft goes only in the `then` of the
  call that sent it, with the text as it stood in the field then:
  `send(op, () => writing.putAway(name, text))`. It stays if somebody has written on since.
  "Cancel" keeps a draft, and the button that opens it again says "Go on writing". A field
  takes letters while something is on its way.
- **Words whose place has gone:** put `YouWereWriting` once on every page that has drafts,
  with all drafts of what the page is about. It is always there, never behind a condition
  of the page: it shows nothing by itself while nothing is lost, and the Undo of "Throw
  mine away" goes when it leaves. `gone(name)` says where a draft was written
  if that place isn't on the page any more, such as "in a line that was taken away
  since", and nothing otherwise. `askOfDraft` and `checkOfDraft` tell which question or
  check a draft belonged to.
- **A message with something to press,** such as "Undo it", is not pushed out by later
  ones in its first five seconds. After that the oldest go as soon as there are more than
  three. So what a message offers has to be somewhere else too: the undo of a change is in
  the history of its issue. Where it is nowhere else, as with words that were thrown away,
  the message gets `onlyWayBack`. Then it stays its whole time, and there is only ever one
  of it, which counts what comes after. `YouWereWriting` does that by itself. A page with
  more buttons that throw words away calls `useThrowAway` from `web/src/parts/thrown-away.ts`
  once, and gives what it gets to its `YouWereWriting` as `drop`. Its Undo never writes over
  newer words. Where a draft is something new, such as a comment or a new line of a list,
  give it `isOnItsWay` and `placeAgain` too.
- **A question and a check** are `Question` and `Verdict` (with `OnlyYou`) from
  `web/src/parts/`, on every page. Each one stands in a small component of its own, which
  calls `useSend()` for it alone, and which gets a `key` where it is used:
  `<Asking key={askKey(ask)} ask={ask} />` and
  `<Checking key={checkKey(issue.id, finishedAt)} issue={issue} finishedAt={finishedAt} />`.
  Never one `useSend()` for the page: the server's no to one answer would stand at the next
  question, and two questions would turn each other off. Inside, both parts take `writing`
  and that `sending`, and give `then` to what sends:
  `onAnswer={(answer, then) => sending.send({ owner: { answer: { ask: ask.id, answer } } }, then)}`,
  and for a check `sending.send({ check: { id, pass, text } }, then)`. Call `then` only
  after the server's yes. The drafts of a check go by `finishedAt`, so that words about one
  piece of work never stand at the next. A notice of Nonlinear's own is a question about no
  issue: `ask.issue` is `null`. Its drafts go under the question itself, named in the way
  the store names everything that is no issue: ``useDrafts(ask.issue ?? `ask-${ask.id}`)``.
  `Asking` and `Checking` in `web/src/gallery/shared.tsx` show all of it.
- **Where the focus goes when something goes away:** never to `<body>`. For a plain list
  whose lines go, `<ul ref={useNextLine()}>` with `data-key` on each line: the next line,
  else the one before, else the list, and never a button in a line. For lists of React
  Aria and for boards there is `useLines`. For anything else that goes with the focus in
  it, `useGoesAway(returnTo)` gives the `ref`, and `returnTo` says where, such as the button
  that opens it again. All three know whether whoever sits here pressed something in it.
  Then the keys go on at once. If it went by itself, the keys rest. A press says nothing if
  the server can say no to it. So a box that sends something says itself whose doing it
  was, with `useSentIt` as the second argument of `useGoesAway`, as `Question` does. A
  button that turns into another one loses the focus too: keep one button and change its
  words.
- **The head of a screen** is `PageHead`, with its pages as `tabs` (except settings screens, whose
  pages stand in the left list). A page of settings that another one leads to, such as "Names in
  folders", names that one in `behindPage` beside its words. It has no line in the left list then:
  the line of the other page is marked while it is open, the search finds it, and `behind` is the
  way back. A page of settings is
  `Settings` with a `SettingsLine` for each thing. Whatever leads to the page that is open
  says so with `current` on `Leads`. A title in a row, a line or a card goes into `Title`,
  which ends it after two lines, or as many as it is told. `flagWords` says "Blocked by
  TST-21" and "Same files as 3 issues".
- **A row that goes to another group** keeps the focus only if it stays the same element.
  So make one flat list, with the ID of the issue as the `key` and the titles of the
  groups as lines in it. In the columns of a board it can't stay, and neither can it far
  down in a long list. `useLines` remembers which line has the focus and gives it back, and
  its `returnTo` is for what hangs on a line. A menu that is open on it closes. Never ask
  whether an element is still on the page: a list that draws only what is in sight uses it
  again for another line. Go by the key of the line. And don't count on being asked where
  the focus goes: a list of React Aria takes the focus that comes back from a menu for
  the line that had it last, and if an agent took that line away or moved it in the same
  moment, it hands the focus to the next one by itself. `useLines` sees that too: a line
  that only moved gets the focus where it stands now. One that is gone leaves the focus on
  the next one, and the keys rest at once: nobody pressed anything for that. Tests with a clock that stands still never see this, because the page has always
  drawn the agent's change first. `web/tests/real-clock.spec.ts` lets the two race. For a
  picture or two after somebody closed a menu, nothing has the focus. A key in that
  moment is lost, so the keys rest then as well. They don't rest whenever nothing has the
  focus, as after the page opens: a key is for the whole window then.
- **A row with cells of its own,** as in the table of issues: the line of a cell is its row, so
  `useLines` and all that goes by lines works there too. Give it `takes`, which says what part of
  a row takes the focus that comes back: the cell of the column that somebody is in. A `Table` of
  React Aria has no `disallowTypeAhead`: it goes to a row by the text of its heading cell. So
  that text begins with a sign that nobody types, see `SILENT` in `web/src/screens/table/table.tsx`.
- **Another way to look at the issues of a place** goes into `another` of `Issues`
  (`web/src/screens/issues/another.ts`): search, filter, the bar for several, the question about
  claims and the focus are there already. `useTable` is the example. Its columns are one list,
  `web/src/screens/table/columns.ts`: another column is another entry, and nothing more.
- **Lines that somebody puts in another order** are a `GridList` of React Aria with all that `useMoving`
  gives back, and a `MoveGrip` in each line, from `web/src/screens/table/moving.tsx`: the pointer, the
  keys and VoiceOver work then. A list with `keyboardNavigationBehavior="tab"` lets no key but Tab out
  of a line, and so a small window around it would never hear Esc. `useMoving` sees to that, and to
  a line that goes away while it is moved. In a test go to the line itself first and then with Tab
  to its grip, as a person does. React Aria begins to move at the line that had the focus last,
  and a `focus()` on the grip isn't that.
- **A question that closes by itself** says so: `onClose` of `Ask` is given `true` then. Nothing was
  changed, and whoever was asked may not have seen it go.
- **A canvas** (`web/src/screens/canvas/`). Only `excalidraw.ts` calls Excalidraw, and it is loaded once a
  canvas opens. From anywhere else take `import type`. `sync.ts` saves what is drawn and takes in what
  others drew. It goes by the numbers of the core's changes and never by Excalidraw's `version`, or an
  agent's change after a drag is lost. Give Excalidraw only props that stay the same: with a new one at
  each draw it never stops drawing. `web/scripts/canvas-parts.ts` takes the addresses of others out of it
  and stops the build if a new version has them elsewhere. `docs/notes/stage-8-trial.md` says what was
  tried. Notes on a spot are in `web/src/parts/notes/`, for other places too. The lists of canvases draw
  their small pictures with `sketch.tsx`, never with Excalidraw. "Talk" and "Ask an agent" have no messages
  of their own: they send notes about the whole canvas. A screen that somebody draws is a `frame`, and
  deleting one leaves what was drawn on it. The name and the picked design are fields of an edit on
  `{ canvas: id }`, and so is where it is linked (`links`): the table `canvas_links` has the lines.
  A picture that was touched up has `customData.touched` in its shape: the hash of its original, that of the
  version without its background, and the steps (`picture/steps.ts`). `fileId` is what they give. A canvas keeps
  the files of all three (`files_of` in `crates/core/src/canvas/draw.rs`), so whoever lets a shape name another
  file adds it there. A shape that comes from a file or a copy goes through `anew` in `copies.ts`: with its old
  ID it would take the place of the first one. Where a canvas can be sent is one list, `useDestinations` in
  `places.tsx`. `goesAlong` in `along.ts` is all that a chat needs of the canvases that belong to it, and
  `pictureOfScreen` in `screen-picture.ts` answers for the picture of a working screen.
- **From a canvas to an issue** goes through `crates/core/src/canvas/filed.rs`: the note or the design names its
  issue, and the issue shows the canvas, in the step that files it. The version that an issue was made of is
  not written down there. It is the one in `kept` of the pick that counted when the issue was made, also after undo
  and redo. The page sends everything in one request, because Undo takes a new issue back only while
  nothing else has happened to it. What is added to an issue that is there already follows the same rule: once its
  comment was edited or answered, that step stays as a whole. A window files only the pick that it
  shows (`is_still`, and `useChanged` in `into-issues.tsx`), whatever the canvas shows by now, and its picture has
  one maker, `pictureOfPick`. A design or a note belongs to one issue that is there. If that one goes, `settle` gives
  it back to the older one. The brief counts only the notes that were filed with
  the issue, and if the canvas is the issue's own, it says how many others there are. And a requirement that came from an agent's note keeps its author in the event `note.line`. The link on
  the issue stays as long as another note or design there needs it, or if somebody made it by hand.
- **Waiting for a screen** always ends with a reason (`canvas/waits.rs`), and a late screen still fills its place
  unless somebody else was asked. Each request has the number of its note. Whoever stops, reminds or asks somebody
  else names it, and nothing happens if there is a newer one. Who hears what the owner answers in a thread is said
  by one function, `hears` in `notes.rs`, and the page shows its answer as `NoteView::hears`.
- **What an agent wants to see of a canvas** is a question to the windows, because only they can lay a screen out.
  It waits in memory in `crates/server/src/canvas_asks.rs`, every whole window hears of it
  (`web/src/screens/canvas/for-agents.tsx`), and the first answer counts. A picture goes into no file. If the
  canvas or the project's look changes meanwhile, the window is asked once more. If that one is overtaken too, the
  agent gets it and is told (`outdated`), so nobody who draws keeps it waiting. Whether an agent may see the canvas
  is asked before and once more at the end. The question goes with the last one who waits for it, and a selection
  goes with its window, which the stream names (`/v1/changes?at=5&window=…`).
  What is hard to read or to press is found in `measure.ts`, for agents and for the page alike.
- **A screen that is HTML** is such a `frame` too. Its body names a line of `canvas_screens`
  (`customData.screen`), and only `crates/core/src/canvas/screens.rs` changes that name: whatever a window
  sends there, the thing keeps its own, or a drag would bring an old version back. The page goes by
  `CanvasThing::screen`. **What an agent wrote never runs.** It is cleaned by `canvas/html.rs`, with
  `canvas/css.rs` for its styles, before it is saved, and it stands in a frame without scripts at `/frame`,
  which has a policy of its own. The window cleans nothing by itself. A page that is too deep or has too many
  parts is refused before it is read, or one page could hold up everybody who writes. The frames lie below
  Excalidraw's canvas, so no press ever reaches what is in them: `frames.ts` asks the page inside which part
  is below the pointer. A part goes by its path, counted by elements from the body, in the core and in the
  window alike. Only the window knows where a part is, and only the core (`find_again`) which one it is in
  another version. The look of a project is a field of the project (`Field::Look`).
  Every picture of a screen, for a note or a list, is its page written into an SVG by `addressOf` in
  `frames.ts`, from a real frame: only there the styles are worked out, and the page's own policy refuses
  them elsewhere. A screen that is pasted, on the same canvas too, is one of its own: `bring` copies its HTML,
  and its history starts there.
- **A version is the same screen later, and an alternative is another idea,** which is a screen of its own. A pick
  (`CanvasPick`) keeps in `kept` what the owner saw: the version, the size, the mode and the styles. Only the
  owner moves it. Whether the canvas shows something else by now is worked out in `since` in `canvas/pick.rs` and
  nowhere else, and a pick from before `kept` says that its version is unknown. `tell` there says which agents
  hear of it. Two of anything side by side is `compare.tsx`. Which part is which comes from the core
  (`ScreenView::beside`), and what looks different is measured in `differences.ts`. The name and the star of
  a version stand in the shape (`customData.versions`), so history and undo have them already. Bringing back
  an earlier canvas (`canvas_back`) never takes away what was added since.
- **The map of what waits for what** (`web/src/screens/map/`) draws only what is in sight, so what
  a key leads to may not be on the page yet. `goTo` draws it, `reveal` moves the map to it, and
  then it gets the focus. `docs/notes/map-trial.md` says what React Flow and dagre can do and what
  not, and which test to look at when one of them gets a new version.
- **Work beside the page:** Only `web/src/screens/map/use-map.ts` and
  `web/src/screens/docs/use-count.ts` may start a worker, for the map and for counting while
  someone writes. A worker has no `document`. So it takes nothing from `web/src/icons/` or
  `web/src/parts/` that draws, not even through another file: `finishes.ts` stands alone for that.
- **"Nobody"** is a choice with an `id` of its own, in both directions: it comes out of
  `onChange`, and `value` needs it too, not `null`.
- **Times:** from `web/src/parts/ago.tsx`, and `useClock` for anything else that
  changes with the time. No timer of your own, and no `Date.now()` while drawing.
- **A day to pick:** `DayPick` for one day, `DayRange` for a beginning and an end, from
  `web/src/parts/day-pick.tsx`. A day goes in and comes out as the core keeps it,
  `2026-12-28` or `null`, and no time zone moves it. The week and the order of "3/4" go
  by the region of the Mac. The page can't find that out by itself, so the app has to
  say it once: `<I18nProvider locale="en-AT">` around everything, always `en` and then
  the region. After a new beginning give `DayRange` its new `from` at once, and don't
  wait for the server: the end comes back together with the `from` that it was given.
- **Links:** `TextLink`, or a `Button` with an `href`. An address on the internet
  opens outside of the window, through `LinksProvider`. Without that one around it, a
  link in a text is only words. Never set `location`. Its `issue` is asked for the IDs in
  a text each time that the text is drawn: let it look up what the window has already,
  and never ask the server. It may be a new function each time.
- **Texts that somebody wrote:** only through `Markdown`, with `outside` if nobody of
  the crew wrote it. It is made for texts that stay as they are. All texts on the page
  share half a second in three, so one that grows ten times a second takes that from the
  others. A text that only ran out of time gets one more try with half as much again,
  when nothing else waits and nothing was drawn for three seconds. A text that the parser
  can't finish takes all of that too, so the second try stays well under a second.
- **A title that somebody else wrote,** and anything else of theirs that isn't a
  `Markdown`, goes into `Words` from `web/src/parts/long-words.tsx`, or into `Found`.
  WebKit takes long for some words of 500 letters, and a board has many titles. `check`
  refuses `{title}` and `{issue.title}` anywhere else but in `Title`. It can't see a title
  that has another name, or that is a part of a longer text.
  Where the owner decides by such a text, as by the name in the file of a folder, it goes into
  `AsNamed` or `FolderPath` from `web/src/screens/said/folder-name.tsx`: on a line of its own,
  never in a sentence of ours. Signs that nobody sees, or that turn writing around, are "�" there.
- **A part puts what it is given to show into `AnyWords`,** from
  `web/src/parts/any-words.tsx`: only text goes into `Words` there, and anything else stays
  as it is. So whoever hands a part more than text, such as a name in bold, puts `Words`
  around that name. Each place in a part where such a text can stand is in `places`, in
  `web/src/gallery/any-parts.tsx`, and `web/tests/places.spec.ts` tries them all. A test says
  so if a new part isn't there. A new place in a part that is there you have to put in
  yourself.
- **Whoever adds something to `Markdown`:** a text may show four times what was written,
  and 20,000 on top. One place holds that: `countAll` in `web/src/parts/markdown.tsx`
  counts every piece and every letter right before the text is drawn. So whatever a text
  shows has to be a part of it by then, as the title of an issue is. A part that gets words
  from the page or from anywhere else while it is drawn is never counted, and one comment
  can hold the window up with it. The test "whatever a text refers to" in
  `markdown.test.tsx` holds what is really drawn against the count. It lists every thing
  that may be in a text: put a new one there, and into the texts that it draws. What the
  window knows is asked in `useKnown`, before the text is read. `check` refuses `useLinks`
  anywhere else in `markdown.tsx`. It can't see a part that asks in another way.
- **Letters that WebKit takes long for:** `common` in `web/src/parts/long-words.tsx` lists
  the letters in which people write long words. Only a word of those stays whole up to
  forty letters. A word with any other costly letter gets places to break after twenty,
  and all of it counts as the worst that was measured for any letter. So a letter that
  nobody thought of is slow to get its format, but never slow to show. That has a price
  for whoever writes in such letters: a text that waits for its turn, or gets no format,
  shows only its beginning at first, as much as takes ten milliseconds by that count.
  That is 150 to 300 of these letters. The rest comes with a button. So a script that
  people write whole comments in belongs on the list, if it is fast enough. Whoever puts a
  range into the list measures it first, in whole words of 38 and of 20 by chance, in
  four shapes: 48,000 letters in a column of 186 pixels and in one of 100, a title of
  46,400 letters that four links show inside of 32 quotes, and a page of twenty comments
  of 5,000. The tests "the letters of no block of Unicode" in `web/tests/texts.spec.ts`
  have these shapes.
- **Whatever shows a long text in another way** has to be tried in WebKit first, layout
  included. `web/tests/texts.spec.ts` has the texts for that, and
  `TEXTS=5000 npx playwright test tests/texts.spec.ts` looks for more. Measure in the
  fonts of the window, as `gallery.html?only=texts` has them: in a browser's own font
  some letters take less than half as long. And put something that can be pressed on
  the page before the text. With the first such thing React Aria adds a style sheet, and
  WebKit lays out everything a second time.
- **Marks beside words** get `silent`, or VoiceOver says it twice. The part `Flag` is in
  `web/src/icons/marks.tsx`. `web/src/wire/Flag.ts` is only its type.
- **Styles of a screen** go into `@layer screens`. What has a ground of its own sets
  `--ko` to the same color, or the signs in the marks on it are wrong, and with Stamp those in
  most icons. On the ground of the window itself, `--side`, that has to be said too.
- A field with several lines grows with its text from Safari 26.2 on. In an older web
  view it scrolls. Both have to look right.
