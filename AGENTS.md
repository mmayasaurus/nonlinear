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
  changes what a start does or keeps changes it too, and
  `crates/server/tests/read_me.rs`, which does what it says.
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
  documentation. The pinned versions are in `Cargo.toml`. Don't move `rusqlite`
  past 0.43 until `rusqlite_migration` accepts the newer version.

## Checks to run

```sh
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
scripts/check-names.sh
scripts/check-private.sh
```

After a change to how a start or a stop works, also stop the real program hard
many times, at other moments than usual:

```sh
HARD_STOPS=500 CHANCE=2 cargo test -p nonlinear-server --test cut_off every_start
```

`scripts/check-private.sh` skips itself, and says so, on a computer with no
private word list. If a list is set up but can't be read, it fails.
