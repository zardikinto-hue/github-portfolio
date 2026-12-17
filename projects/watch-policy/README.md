# watch-policy

`watch-policy` is a dependency-free Rust crate for planning a repeated offline
observation. It keeps scheduling state in memory and uses caller-supplied
logical ticks instead of reading a clock.

## What works

- bounded exponential backoff with checked, saturating multiplication
- a configurable initial delay and maximum delay
- reset to the initial delay after every successful observation
- pause and resume without advancing the schedule while paused
- `last_success`, health, failure count, current observation, and next due tick
- change events only when the observed value differs from the previous value
- deterministic behavior at `u64::MAX`, including an explicit exhausted state

The crate is useful as the policy layer around a watcher. The caller decides
when to ask for an observation and supplies either a value or a failure.

## Boundaries

This crate does not perform network or file I/O, sleep, spawn tasks, read a
system clock, persist state, or fetch real data. It has no async runtime,
browser, account, trading, or company integration. It does not retry an
operation by itself: `Watcher::is_due` tells the caller when an attempt is
allowed, and `success` or `failure` records its result.

Logical time is an unsigned tick chosen by the caller. A due time that would
exceed `u64::MAX` enters an explicit exhausted state with no next due tick;
this avoids overflow and prevents an immediate retry loop at the final
representable tick. Pausing removes the active due time temporarily. The
remaining delay is measured at `pause(at)` and added to the `resume(at)` tick.
If no delay remained when paused, the watcher is due immediately when it
resumes.

Health is exposed in `WatchStatus` and is not emitted as an event. Repeating
the same observation updates `last_success` and scheduling state but returns
no duplicate observation event. State is in memory only and the observation
type must implement `Clone + Eq`.

## Try it

```sh
cargo test
cargo run --example demo
cargo clippy --all-targets --all-features -- -D warnings
```

The demo walks through failures, pause/resume, recovery, and a repeated value
that produces no duplicate event.
