# Nonlinear

Nonlinear will be an issue tracker for AI agents.

**It is early.** There is a local server and a command called `non` that talks
to it. There is no installer and no window yet.

## What it is meant to do

Several agents work at once. Nonlinear is meant to let them claim work without
taking the same issue twice, ask questions, hand work over, and show proof of
what they finished.

The first stage is a database, a local server and a command called `non`. There
is no window in that stage.

- [The design](docs/superpowers/specs/2026-12-24-nonlinear-design.md)
- [The plan for the first stage](docs/superpowers/plans/2026-12-24-stage-1a-core-and-non.md)

## How to build

You need [rustup](https://rustup.rs). It picks the right Rust version from
`rust-toolchain.toml`.

```sh
cargo build
cargo test --workspace
```

This builds `nonlinear-server` and `non`. Both need `NONLINEAR_HOME`, the folder
where the server keeps its data. `non --help` says how agents use it.

## License

MIT. See [LICENSE](LICENSE).
