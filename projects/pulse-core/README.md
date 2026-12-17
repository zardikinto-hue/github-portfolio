# pulse-core

`pulse-core` is a small Rust library for the state behind a music player. It has no third-party dependencies and does not play or load audio.

## What works

- Tracks use caller-supplied `TrackId` values, so identity stays independent of queue position and display metadata.
- The queue rejects duplicate IDs and supports direct selection, `next_track`/`previous` navigation, and repeat off/all/one.
- Seeded shuffle is deterministic for the same queue state and seed. It retains playback history and the current track, then permutes each remaining track once. Clearing shuffle restores insertion order while retaining the current track.
- Favorites combine a replaceable imported snapshot with local additions and exclusions. Removing a favorite records an exclusion that survives later imports; favoriting it again clears that exclusion.
- Unit tests cover queue transitions, shuffle invariants, duplicate IDs, and favorite import behavior.

## Boundaries

This is a library demo, not a player application. It has no audio decoding, metadata lookup, persistence, network import, GUI, or integrations. The caller owns ID assignment and must use IDs that remain stable across its own data refreshes. `Favorites::import` replaces the previous imported snapshot; state is held in memory only. An exclusion remains until that ID is explicitly favorited again.

## Try it

Run the library tests:

```sh
cargo test
```

Run the walkthrough:

```sh
cargo run --example demo
```

The example creates a queue, applies a seeded shuffle, advances playback, and refreshes imported favorites while preserving a local removal.
