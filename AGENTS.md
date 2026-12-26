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
  an `events` row. One exception: "last heard from" times are not events,
  because they would bury the real history.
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
the built page in WebKit. `npx playwright install webkit` gets WebKit once. It
doesn't start inside a command sandbox on a Mac.

## Packages for the window

- Exact versions only, and `web/package-lock.json` is committed.
- Packages run no programs while they are installed. `web/.npmrc` sees to that.
- What ends up in the page belongs under `dependencies`, everything else under
  `devDependencies`. `web/licenses.json` lists the licenses that may ship, and
  names each tool that has another one. Don't add a license that may ship. Ask
  the owner.
- There are two TypeScripts. `@typescript/native` is version 7 and checks the
  types. `typescript` is version 6, because `typescript-eslint` can't work with 7
  yet. Take version 6 out when it can.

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
