# snapshot-diff

`snapshot-diff` compares two caller-supplied keyed snapshots and emits a
deterministic list of added, removed and updated entries.

## What works

- stable output order backed by `BTreeMap`
- explicit duplicate-key errors
- counts for each kind of change
- unchanged snapshots produce no events
- generic keys and values with small, readable types

The crate is useful when a caller needs to explain what changed between two
catalog, inventory, settings or watcher results. `watch-policy` answers when to
check; `snapshot-diff` answers what changed.

## Boundaries

This is an in-memory comparison library. It does not perform network or file
I/O, serialize values, retain history, apply patches, read a clock or fetch
data. The caller supplies stable key identity. Values must implement `Eq` and
`Clone` when producing a diff.

## Try it

```sh
cargo test
cargo run --example demo
```
