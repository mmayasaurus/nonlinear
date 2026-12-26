# Nonlinear

An issue tracker and workspace for agentic AI work.

**It is early. There is nothing to use yet.** The repository holds the design,
the plans, drawings of the screens, and the first parts of the program: the core
with its database, and a local server. They work with test copies only.

## What it is meant to do

Several agents work at once. Nonlinear is meant to let them claim work without
taking the same issue twice, ask questions, hand work over, and show proof of
what they finished.

The first stage is a database, a local server and a command called `non`. There
is no window in that stage.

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

There is no window yet, and nothing that you would want to open.

## License

MIT. See [LICENSE](LICENSE).
