# Nonlinear

An issue tracker and workspace for agentic AI work.

**It is early. There is nothing to use yet.** The repository holds the design,
the plans, drawings of the screens, and the first parts of the program: the core
with its database, a local server, a command called `non` that talks to it, and
a Mac app with an icon in the menu bar. They work with test copies only. There
are no screens and no installer yet.

## What it is meant to do

Several agents work at once. Nonlinear is meant to let them claim work without
taking the same issue twice, ask questions, hand work over, and show proof of
what they finished.

The first stage is a database, a local server and a command called `non`. There
is no window in that stage.

- [A guide for whoever owns the work](docs/guide/for-you.md), and
  [a short one for agents](docs/guide/for-agents.md)
- [What Linear has, and what becomes of it here](docs/linear-parity.md)
- [The design](docs/superpowers/specs/2026-12-24-nonlinear-design.md)
- [All plans, and what can be built side by side](docs/superpowers/plans/README.md)
- [The plan for the first stage](docs/superpowers/plans/2026-12-24-stage-1a-core-and-non.md)

## How to build

You need [rustup](https://rustup.rs). It picks the right Rust version from
`rust-toolchain.toml`.

```sh
cargo build
cargo test --workspace
```

On macOS, `cargo build` builds `nonlinear-app`, `nonlinear-server` and `non`.
For just the server and the command, use `cargo build -p nonlinear-server -p non`.
Set `NONLINEAR_HOME` to a folder for tests. Before running the app, set `HOME` to
another test folder too, so the Mac saves window positions there. `non --help`
says how agents use it.

The desktop app (`nonlinear-app`) is Mac-only. On Linux, build and test the rest
of the workspace with `--exclude nonlinear-app`. On GitHub, pull requests run
most Rust and browser tests on Linux and keep Mac-only checks on Macs; pushes to
`main` also run the full Rust and browser suites on Macs.

## How to begin again from a backup

If the Mac or its data folder is gone, everything is in the newest backup. There is
no button for this yet, so it is done in the Finder.

1. Quit Nonlinear.
2. In `~/Library/Application Support`, give the folder `Nonlinear` another name and keep it,
   if there is one. Then make a new, empty folder `Nonlinear`. (A test copy has its data where
   `NONLINEAR_HOME` says.)
3. Find the backups. They are in the folder `backups` of the old data folder, and in the
   second backup folder, in the folder whose name begins with `nonlinear-backup-`. If there is
   more than one of those, each has the time in its name at which it was made, and one without
   a time is older. Take the newest one that has a backup in it. These steps are in there too,
   in `READ ME.txt`.
4. Copy `nonlinear.db` out of the newest one into the new folder. When they are sorted by name,
   the newest is the last one whose name begins with a year. Leave out any whose name ends in
   `.partial`: it was cut off.
5. Copy the whole folder `files` too, which is beside the backups. It has the attached files.
   It has the files of chats too.
6. Start Nonlinear, and look whether your issues are there. If they aren't, do this again with
   the backup before, or with an older folder: somebody may have begun with an empty database
   first. If Nonlinear says that there is no second backup folder, choose it again.

Leave the backups where they are.

## License

MIT. See [LICENSE](LICENSE).
