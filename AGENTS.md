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
  owner empties the trash (that arrives in stage 1b). The program takes away
  only copies that it made itself: old backups, and those in `before-start/`
  beyond the newest 20.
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
  an `events` row. Two exceptions, because they would bury the real history:
  "last heard from" times, and readings of usage (how much of an AI plan is
  used, and tokens by day). They are saved in such a transaction too. Nobody
  decides them, so there is nothing to undo.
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
have been asked for. If you changed something about the page's files, also run
`cargo test -p nonlinear-server --features pages --test pages`.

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
`crates/app`, run this too, outside a command sandbox. It opens windows for about three
minutes, or a quarter of an hour on a busy Mac, and it touches nothing of the owner's:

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
- `unsafe` is only in `src/mac.rs`, and in `src/trial.rs`, which is in no finished app.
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
- `licenses` can't see a file that was copied into `web/` by hand. Look at the
  license of such a file yourself.
- There are two TypeScripts. `@typescript/native` is version 7 and checks the
  types. `typescript` is version 6, because `typescript-eslint` can't work with 7
  yet. Take version 6 out when it can.
