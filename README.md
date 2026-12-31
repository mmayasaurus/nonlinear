# Nonlinear

An issue tracker and workspace for agentic AI work.

**Nonlinear is in development. There’s nothing to download yet.** This repository
contains the Mac app, its screens, a local server, the database and the `non`
command, along with design notes, plans and mockups.

## What you can do

Use the Mac app to organize issues by team and project, see who’s working on
each issue and review the history. Agents use `non` to claim issues, ask
questions, hand off work and submit proof. A claim keeps two agents from
claiming the same issue at once.

- [A guide for whoever owns the work](docs/guide/for-you.md), and
  [a short one for agents](docs/guide/for-agents.md)
- [What Linear has, and what becomes of it here](docs/linear-parity.md)
- [The design](docs/superpowers/specs/2026-12-24-nonlinear-design.md)
- [All plans, and what can be built side by side](docs/superpowers/plans/README.md)
- [The plan for the first stage](docs/superpowers/plans/2026-12-24-stage-1a-core-and-non.md)

## How to build

[rustup](https://rustup.rs) selects the Rust version in `rust-toolchain.toml`.
To build the Mac app with its screens, use the Node version in `web/.node-version`
and run these commands from the repository root.

```sh
(cd web && npm ci && npm run build)
cargo build --locked -p nonlinear-app --features pages
cargo build --locked -p nonlinear-server -p non
```

The last command builds just the server and command-line tool. Run `non --help`
for the agent commands. On macOS, plain `cargo build` builds all three programs
without embedding the screens. Use `cargo test --workspace` to run the Rust tests.

Use test data for these builds. Set `NONLINEAR_HOME` to a test folder. Before
starting the app, also set `HOME` to a separate test folder so the Mac saves
window positions there.

On Linux, add `--workspace --exclude nonlinear-app` to `cargo build` or
`cargo test`. The desktop app requires macOS. GitHub runs checks based on the
files in each pull request. Pushes to `main` run the full Linux checks. Every
eight hours, if `main` has changed, the Mac checks run the full Rust and browser
suites too.

## Restore a backup

If Nonlinear opens, go to **Preferences → Backups**. Choose **Preview backup**
next to the backup you want, then **Restore this backup…**. Nonlinear keeps your
current data in a folder next to its data folder.

A backup doesn’t include later changes. Some attachments may be missing.
Backups list saved work folders, but their files are in `states` in the original
data folder. Keep that folder if you still have it.

### Restore a backup in Finder

Use these steps on another Mac or if the data folder is missing.

1. Quit Nonlinear. If you also run `nonlinear-server` in Terminal, press Control-C
   there and wait for it to stop.
2. In `~/Library/Application Support`, rename any existing `Nonlinear` folder and
   keep it. Make a new, empty folder named `Nonlinear`. For a test copy, use the
   location set by `NONLINEAR_HOME` instead.
3. Look in `backups` in the old data folder or in the second backup location,
   in the folder whose name begins with `nonlinear-backup-`. If there are several
   folders, use the newest one that contains a backup. The name gives the creation
   time. Folders without a time are older. You’ll also find these steps in
   `READ ME.txt` there.
4. Sort the folders by name. The last one starting with a year is the newest.
   Skip folders ending in `.partial`. Those backups are incomplete.
   Copy `nonlinear.db` from the newest backup into the new folder.
5. Find the `files` folder next to the backups. Copy the entire folder into the
   new data folder. It contains your attachments. It also contains chat files.
6. Start Nonlinear and check for your issues. If issues are missing, try the
   previous backup or an older folder. The database may have been empty when
   the backup was made. Open an attachment. If it’s missing, quit Nonlinear
   and repeat step 5. If Nonlinear reports that the second backup folder is
   missing, select it again.

Leave the backups where they are.

## License

MIT. See [LICENSE](LICENSE).
