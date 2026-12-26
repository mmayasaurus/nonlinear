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
  owner empties the trash (that arrives in stage 1b).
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
  `web/src/wire/`. GitHub runs it too, and fails if anything changes.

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
  does nothing. `isDisabled` is only for a button that waits for a field here.
- **On a card:** a menu, a question or a small window that a key opens takes `anchor`
  and `isOpen`. Agents go on working meanwhile. If the card goes, `onClose` or
  `onOpenChange` tells you, and `returnTo` says who has the focus then. Without it
  that is the page: its `<main>` needs `tabIndex={-1}`. A question names its issue.
- **A key that opens something:** call `preventDefault`, or its letter is written into
  the line to search with.
- **Times:** from `web/src/parts/ago.tsx`, and `useClock` for anything else that
  changes with the time. No timer of your own, and no `Date.now()` while drawing.
- **Links:** `TextLink`, or a `Button` with an `href`. An address on the internet
  opens outside of the window, through `LinksProvider`. Never set `location`.
- **Texts that somebody wrote:** only through `Markdown`, with `outside` if nobody of
  the crew wrote it.
- **Marks beside words** get `silent`, or VoiceOver says it twice.
- A field with several lines grows with its text from Safari 26.2 on. In an older web
  view it scrolls. Both have to look right.
