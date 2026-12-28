# Rules for agents working on Nonlinear

Read these before you change anything. The project owner is "the owner".

- **Costs nothing.** Use no paid service, and no service that needs a card.
  Before starting an agent program, remove paid API keys from its environment.
- **No built-in names.** Put no agent, project, account or person's name in
  code, default data, tests or help text. Tests use `agent-a`, `agent-b` and
  the team prefix `TST`. `scripts/check-names.sh` checks for the sample names
  used in the mockups.
- **Never block an agent.** Hooks finish within 2 seconds and always exit 0.
  When the server can't be reached, `non` retries for 5 seconds, then exits 1
  with exactly this message:
  `Nonlinear isn't running. Carry on with your work and try again later.`
- **Never lose work.** Nothing is deleted. `trashed_at` hides it. Only the
  owner empties the trash. By itself the program takes away only copies that it
  made (old backups, copies of attached files that nobody changed, and those in
  `before-start/` beyond the newest 20), and files that somebody sent and nobody
  attached for a day.
- **Never refuse a folder that nobody changed,** whatever moment the last run
  was stopped at. `crates/core/src/before_start.rs` decides that.
- **Keep the text for people true.** `crates/core/src/before_start_read_me.txt`
  says what to do by hand after a file of the database was swapped. Whoever
  changes what a start does or keeps, or how Nonlinear is stopped, changes it
  too, and `crates/server/tests/read_me.rs`, which does what it says. Nobody can
  restore a backup but by hand yet, so no message says to. Once the app can,
  change `go_on_from` and `DAMAGED` in `error.rs`, `damaged` in
  `backup_notices.rs`, and the text.
- **Exit codes:** 0 worked, 1 error, 2 stand down.
- **Every change** happens in one `BEGIN IMMEDIATE` transaction that also adds
  an `events` row. Three exceptions, because they would bury the real history:
  "last heard from" times, readings of usage (how much of an AI plan is used,
  and tokens by day), and what the program notes for itself: which files were
  sent, how far the emptying of the trash has come, that the name of a folder
  goes with that once its agent has left, and what it knows of a repository on
  GitHub that nobody is shown, such as the newest commit of a pull request. They
  are saved in such a transaction too. Nobody decides them, so there is nothing to undo.
- **No secrets** in the repository, logs or database. Keys are stored only as
  SHA-256 hashes.
- **Test copies only.** The stage 1a server refuses to run on the real data
  folder, `~/Library/Application Support/Nonlinear/`. It needs
  `NONLINEAR_HOME` set to another folder.
- **The real `gh` has the owner's sign-in.** No test and no agent's build starts it.
  A server asks GitHub only if `Settings::github` says where the program is, and
  usually it says nowhere. Tests give the path of a script, as
  `crates/server/tests/github.rs` does. With `nonlinear-server --window-for-tests`
  that is `NONLINEAR_GH`. What may be asked at all is in `is_known` in
  `crates/server/src/gh.rs`: three addresses, only for looking.
- Every message a person might read is plain English. All errors are handled.
  No debug printing.
- Checks never run on the owner's Mac as a GitHub runner. Agents may build and
  test there.
- Each task is one branch, one worktree and one pull request. The pull request
  says what was tested, what was only written, and what could still break. It
  merges when checks pass and every actionable review comment is dealt with.
- Before you use a library call for the first time, read that library's current
  documentation. The pinned versions are in `Cargo.toml` and `web/package.json`.
  Don't move `rusqlite` past 0.43 until `rusqlite_migration` accepts the newer
  version.

## Checks to run

```sh
cargo fmt --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
scripts/check-names.sh
scripts/check-private.sh
```

`check-private.sh` skips itself, and says so, on a computer with no private word list.
If a list is set up but can't be read, it fails.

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

If you changed something under `web/`, also run these there. `npm ci` comes first.
`web/.node-version` says which Node.

```sh
npm run check
npm test
npm run licenses
npm run e2e
```

`check` looks at types and style, `licenses` at what we may ship, and `e2e` opens
the built page in WebKit. `npx playwright install webkit` gets the WebKit it needs.
Run that again after Playwright gets a new version. WebKit can't start inside a
command sandbox on a Mac, so run `npm run e2e` outside it. Inside, it says nothing
for three minutes and then fails.

For the types alone use `npm run types`. `npx tsc` looks at nothing here, and
says nothing about that.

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

## The owner's AI programs

- Only the finished app looks at them. A server knows the places that `Settings::places`
  gives it, and none by itself. `Places::of_this_mac` is the only code that finds the real
  ones, and `crates/app/src/given.rs` the only one to call it. Never call it in a test. With a
  `HOME` that isn't the account's own, it looks at nothing outside of that.
- What such a program prints can have an e-mail address or a part of a key in it. So nothing
  of it leaves `crates/server/src/programs.rs` but one of a few answers and a version. What
  nobody can tell is `Unknown`, never `Plan`.
- Whoever starts one takes the names in `crates/wire/src/paid.rs` out of its environment: those
  in `PAID` always, and those of `before_the_folder` if the account has a folder of its own. It is
  asked through `ask` in `programs.rs`, or it could outlive the server.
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

A failure also prints what was in front. "Couldn't be tried" is no yes and no no: the Mac
didn't let the app have the keys. CI runs only the tries about what a page can reach, by
their names: if you add or rename one of them, do the same in the job `page` in
`.github/workflows/ci.yml`. If its Mac opens no window, that job only warns and stays green.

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
  no command. Once the app can put a backup back, change `by_hand` there too.
- Every window is made by `build` in `src/windows.rs`, and no page can call the app. It has no
  Tauri commands and no permissions. A page asks the server, and the server asks the app
  through `Desk`. `tests/rules.rs` checks that.
- A script in a page could send the window's key to another computer without the page's policy
  being asked. Two walls hold that, both in `src/mac.rs`: a list of what a page may load
  (`LIST`), and four switches of the web view that Apple doesn't document (`SWITCHED_OFF`). If a
  macOS has no such switch, the app's log says so and a try fails: then look for another way
  before you change the try. Only `LinkDNSPrefetchEnabled` may be missing, because the list
  holds that too, as WebKit's source says. No try can see a name being looked up.
- The icons are made by `scripts/make-icons.py` from the drawing in `docs/mockups/icon.py`.
  Change the drawing, not the files.
- `unsafe` is only in `src/mac.rs`, in `src/notice_center.rs`, and in `src/trial.rs`, which is in
  no finished app.
- Notices on the Mac: `src/notices.rs` decides whether one comes, `src/words.rs` what it says. It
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
letters or three digits are all that ever comes.

Code in `web/src/` runs in the window, so it can't use anything of Node. If
TypeScript says that it doesn't know `process` or `node:fs` there, find another
way. Don't add Node's types to `web/tsconfig.page.json`.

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
  that is `npm run holes`, which asks npm's registry. Take a version without the hole. If there is
  none yet and it can't hurt us, let it through by its number, with the reason and a day after
  which it counts again: in `web/known-holes.json` as
  `{ "id": "GHSA-…", "reason": "…", "until": "2027-02-28" }`, for Rust in `deny.toml`.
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

## The look of the window

- The parts that every screen is made of are in `web/src/parts/`, the icons, marks
  and portraits in `web/src/icons/`. Look there before you make one. `npm run
  gallery` shows them all, in every theme and font.
- Name a color or a font by its job: `var(--mut)`, `var(--font-head)`. The colors are
  in `web/src/theme/themes.css`, the fonts in `web/src/theme/fonts.css`. `check`
  refuses any other way.
- For something to press or to write in, take one of the parts. WebKit's Tab key
  passes by a plain `<button>` and `<a>`. `check` refuses those too.
- Put a new part into the gallery, `web/src/gallery/`. The tests in
  `web/tests/look.spec.ts` go over all that is there: contrast in every theme, the
  Tab key, and the size of what can be pressed.
- A font file stays as its maker released it. `web/fonts/README.md` says where each
  one is from.

When you build a screen:

- **Off:** what would change something while the server is away gets
  `off="Not while Nonlinear doesn’t answer"`. It can still be reached, says why, and
  does nothing. If it is open, it closes. A `Popup` with a `Field` in it stays instead,
  and everything in it is off by itself. In a menu without a button, on a card, each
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
  sight. For that take the `line` of `useLines` as its `anchor`. Without `returnTo` the
  page has the focus: its `<main>` needs `tabIndex={-1}`. A question names its issue. Its
  `onClose` says that it is closed, not that nobody answered. Menus and questions stand beside
  the list, one for all its rows, and not in each row: one that goes away with its row
  looks as if it had closed by itself.
- **The keys of a card or a row:** what is typed in something that hangs on it comes to
  its `onKeyDown` as well. So that begins with
  `if (!event.currentTarget.contains(event.target as Node)) return`. A key that opens
  something calls `preventDefault`, or its letter is written into the line to search
  with.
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
  - **These always go through:** the arrows, Home, End and the page keys inside a list,
    with Shift too; Tab and Esc; keys with ⌘ or Control; Shift, Alt and Caps Lock by
    themselves; a key that an input method takes; and what is typed into a field. Enter in a field of one line is the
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
  of it, which counts what comes after. `YouWereWriting` does that by itself.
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
- **The head of a screen** is `PageHead`, with its pages as `tabs`. A page of settings is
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
  of 5,000. The test "the letters of no block of Unicode" in `web/tests/texts.spec.ts`
  has these shapes.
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
  `--ko` to the same color, or the signs in the marks on it are wrong.
- A field with several lines grows with its text from Safari 26.2 on. In an older web
  view it scrolls. Both have to look right.
