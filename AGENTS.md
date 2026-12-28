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
  sent, how far the emptying of the trash has come, and that the name of a folder
  goes with that once its agent has left. They are saved in such a transaction
  too. Nobody decides them, so there is nothing to undo.
- **No secrets** in the repository, logs or database. Keys are stored only as
  SHA-256 hashes.
- **Test copies only.** The stage 1a server refuses to run on the real data
  folder, `~/Library/Application Support/Nonlinear/`. It needs
  `NONLINEAR_HOME` set to another folder.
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

`check` looks at types and style, `licenses` at what we may ship, and `e2e` builds
the page and a server for tests, and opens the page in WebKit. `npx playwright install webkit` gets the WebKit it needs.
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
letters or three digits are all that ever comes. A build for tries notes down what the page took,
as `window.keptKey` and `window.keptRegion`, because by then nobody else can get at it.

**Before a window goes, the app asks its page.** At the red button, at ⌘W and at Quit the app
runs a small script in the page (`crates/app/src/leaving.js`). The store answers it: `done`,
`saving` or `needs_you`. A window closes when it says `done`. One that needs somebody stays in
front, as does one still saving after two seconds. If a page says nothing at all twice in a
row within a minute, the window closes on the second try. A second Quit within a minute goes
through in any case: the pages are asked once more, and then put what still isn't saved into
drafts. `crates/app/src/leaving.rs`
says what was looked up about this in tao, Tauri and AppKit. A screen has nothing to do for it.

Nothing that a page saves in `pagehide` gets to the server when the app throws a window away.
That was tried. So nothing may wait for `pagehide` to be saved in the app.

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

## What is behind the screens

Everything goes to the server and comes from it through `web/src/store/`. A screen never
calls the server itself: `check` refuses `fetch` and its like anywhere else, and the browser's
storage everywhere. The parts of a screen get all they need as props, and what puts a screen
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
  One of the three has to be there. Until the first answer `answer` is `undefined`. `problem` is
  a sentence. After a temporary fault the last answer stays beside it while the store tries again.
  ```tsx
  const { answer: asks, problem } = useAnswer('ask_list', { parts: ['asks'] })
  const { answer: lines } = useAnswer({ window: { history: { issue: id, before: null, limit: 50 } } }, { issues: [id] })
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
- `place`: a card that was dragged. It shows there at once.
  ```tsx
  await store.place({ id: 'TST-14', from: 3, status: 4, after: 'TST-9' })
  ```
- `call`: anything else. One call is never done twice, however often the connection breaks.
  After seven days a repeat gives a `Refused` with `detail.done` and when it was done.
  What opens something on the Mac is asked once only.
  ```tsx
  const number = await store.call({ comment: { id: 'TST-14', body } })
  ```
- `useSend`: for forms and buttons. The callback runs once saved, even after the form goes.
  It gets `undefined` if the answer expired. `forget` cancels after a no. A second `send` does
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
  written on since. Until the server has it the words are still in the field, so the button
  waits, or a second press makes a second comment. `throwAway` is only for "Cancel". What was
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
- `useStanding`: `here`, `away` with the time of what is on the screen, or `over`: Nonlinear was
  started again, and this window can never save anything more. `store.tryNow()` is for "Try now".
  ```tsx
  const standing = useStanding()
  if (standing.is === 'away') return <Bar since={standing.asOf} />
  ```

**To test a screen,** take `test` from `web/tests/nonlinear.ts` instead of Playwright's. Each
test gets a real server with data of its own, and a window opens as in the app. That takes
about a third of a second. Until the window has its frame, a screen stands in `Dev` of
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
is put in by one line there, and its import. `./shell/screen.ts` says what each word means.

```ts
{ address: '/waiting', name: 'Waiting on you', place: 'news', icon: 'waiting', key: 'waiting', screen: Waiting },
```

- The screen gets what its address names, looked up: `function Issues({ team, page }: ScreenProps)`.
  What isn't there never reaches it: the window says so. One that is `over` another gets `close`.
- It begins with an `<h1>`: `Head` from `./shell/head.tsx`, or its own. `<main>`, the window's
  title, the focus after a change and the frame around an error are the window's.
- Addresses come from `addressOf('/issue/:issue', { issue: id })`. After a change in `all.ts`, run
  `MAKE_ADDRESSES=1 npx vitest run src/screens/shell/screen.test.ts` and commit `addresses.txt`.
- **A choice that belongs to the address:** `useChoice('view', 'board', ['board', 'list'])` from
  `./shell/router.tsx`. Only that file knows the router: `check` refuses it anywhere else.
- **Going back to where one was:** give a list that scrolls a `data-place="issues"`. The window
  keeps how far it was scrolled and which line (`data-key`) had the focus. Anything else:
  `const [folded, setFolded] = useKept('folded', [])` from `./shell/around.ts`.
- **Keys:** only those of `web/src/keys.ts`, through `useScreenKeys(where, act)`. Backspace, ⌘[,
  ⌘] and ⌘Z for a message are the window's. **The number beside an entry** is its `useCount`.
- Try it with `openWindow({ shows: 'shell' })`: made-up screens, in `./shell/made-up/`.

## The look of the window

- The parts that every screen is made of are in `web/src/parts/`, the icons, marks
  and portraits in `web/src/icons/`. Look there before you make one. `npm run
  gallery` shows them all, in every theme and font.
- Name a color or a font by its job: `var(--mut)`, `var(--font-head)`. The colors are
  in `web/src/theme/themes.css`, the fonts in `web/src/theme/fonts.css`. `check`
  refuses any other way.
- The server writes the owner's theme and font into `<html>`, so that no other colors flash up
  first. It writes only names that it knows. So a new theme or font goes into
  `crates/server/src/look.rs` too, and a test says so if you forget it.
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
  says who has the focus then. Without it that is the page: its `<main>` needs
  `tabIndex={-1}`. A question names its issue. Its `onClose` says that it is closed, not
  that nobody answered. Menus and questions stand beside the list, one for all its rows,
  and not in each row: one that goes away with its row looks as if it had closed by itself.
- **The keys of a card or a row:** what is typed in something that hangs on it comes to
  its `onKeyDown` as well. So that begins with
  `if (!event.currentTarget.contains(event.target as Node)) return`. A key that opens
  something calls `preventDefault`, or its letter is written into the line to search
  with.
- **While somebody types,** a menu or a small window can close by itself. After that all
  keys but Tab and Esc do nothing until there is a pause of 0.4 seconds, or the rest of a
  word would change the next card. They don't rest if an answer inside of it took its card
  away in the same moment: a press with the pointer, or Enter or Space on a button. A
  letter is never an answer. A screen that closes something of its own while somebody may
  be typing calls `restKeys` from `web/src/parts/hanging.ts` first.
- **A row that goes to another group** keeps the focus only if it stays the same element.
  So make one flat list, with the ID of the issue as the `key` and the titles of the
  groups as lines in it. In the columns of a board it can't stay. There the screen has to
  remember which issue has the focus and give it back, and `returnTo` finds the issue by
  its ID. A menu that is open on it closes.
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
  refuses `{title}` and `{issue.title}` anywhere else. It can't see a title that has
  another name, or that is a part of a longer text.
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
