# edit-history

`edit-history` is a bounded undo/redo container for owned in-memory state. It
keeps revision behavior explicit for editors, forms and local tools.

## What works

- bounded history with a required positive capacity
- undo and redo at clear boundaries
- a new commit after undo discards the redo branch
- oldest states are evicted when the capacity is full
- arbitrary owned state works without `Clone` or `Eq`

The crate is a small state container for the same clear and reversible behavior
used by the Briefline browser tool.

## Boundaries

This crate stores caller-supplied snapshots in memory. It does not execute
commands, calculate diffs, persist history, provide concurrency or decide when
a state is worth committing. Every `commit` is intentional, including equal
values.

## Try it

```sh
cargo test
cargo run --example demo
```
