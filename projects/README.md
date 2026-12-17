# Standalone Rust demos

Small Rust examples for visitors who want to read the code and run it locally.
Each demo is dependency-free and works offline: it uses only the Rust standard
library, keeps state in memory, and does not require credentials, network access,
or external data.

## Demos

### [`pulse-core`](./pulse-core/)

A deterministic queue and favorites library. The [walkthrough](./pulse-core/examples/demo.rs)
shows seeded shuffle, repeat mode, queue navigation, and favorites that keep
local removals across imported snapshots.

It does not play or load audio, decode files, fetch metadata, persist state,
provide a user interface, or connect to other systems.

### [`watch-policy`](./watch-policy/)

An in-memory observation policy with bounded backoff, pause/resume, health
state, logical ticks, change events, and an explicit exhausted state when no
future `u64` tick can be represented. The
[walkthrough](./watch-policy/examples/demo.rs) shows failures, pausing,
recovery, and a repeated value without a duplicate event.

It does not perform network or file I/O, sleep, spawn tasks, read a system
clock, persist state, fetch data, or retry an operation by itself. The caller
supplies logical ticks and records observation results.

## Run a demo

Run these commands from this directory:

```sh
cargo run --manifest-path pulse-core/Cargo.toml --example demo
cargo run --manifest-path watch-policy/Cargo.toml --example demo
```

## Format, check, and test

The current layout contains two standalone crates and no workspace manifest.
For a Cargo workspace, the corresponding workspace-level commands are:

```sh
cargo fmt --all -- --check
cargo check --workspace --all-targets
cargo test --workspace --all-targets
```

For the crates in this directory, use explicit manifests:

```sh
cargo fmt --manifest-path pulse-core/Cargo.toml -- --check
cargo check --manifest-path pulse-core/Cargo.toml --all-targets
cargo test --manifest-path pulse-core/Cargo.toml --all-targets

cargo fmt --manifest-path watch-policy/Cargo.toml -- --check
cargo check --manifest-path watch-policy/Cargo.toml --all-targets
cargo test --manifest-path watch-policy/Cargo.toml --all-targets
```
