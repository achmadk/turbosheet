# Extract the runner protocol and scheduler

## Why

`turbosheet-core` still holds the wire protocol, result types, planning,
scheduling, and worker supervision. That keeps `cargo test`, property tests,
fuzzing, and mutation testing coupled to a crate that also owns reporters and
configuration. The mission's verification standard cannot be met from there.

## What Changes

- Add `turbosheet-protocol`: `Frame` enum, CBOR codec, result and plan types.
- Add `turbosheet-runner`: discovery, plan building, scheduling, retries,
  worker supervision, shutdown.
- Keep `turbosheet-core` for configuration, classification, and reporters, with
  temporary re-exports so no caller changes.
- Reserve a fuzz target for the frame codec (built in a later gate change).

## Acceptance

1. `cargo test -p turbosheet-protocol -p turbosheet-runner` runs without Node or
   N-API symbols.
2. The meta corpus still reports the same 84 asserted results and every fixture
   outcome is unchanged.
3. `cargo fmt`, workspace clippy with `-D warnings`, and `cargo test --workspace`
   pass on the six-target build matrix.
4. No public `tsheet` behaviour changes; protocol version stays 1.
5. `DECISIONS.md` records why reporters stay in `core` for now.

## Impact

- Workspace layout and module paths; no behaviour change.
- Unblocks property tests for planning/scheduling and fuzzing for the codec.
